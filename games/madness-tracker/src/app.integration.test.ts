import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import { PrismaClient } from "@prisma/client";
import { chromium, expect as browserExpect } from "@playwright/test";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createApp } from "./app.js";

let postgres: StartedPostgreSqlContainer;
let database: PrismaClient;
let server: Server;
let origin: string;

async function startServer() {
  database = new PrismaClient({ datasourceUrl: postgres.getConnectionUri() });
  server = createApp(database).listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected a TCP address");
  origin = "http://127.0.0.1:" + address.port;
}

async function stopServer() {
  if (server?.listening) {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
      server.closeAllConnections();
    });
  }
  await database?.$disconnect();
}

beforeAll(async () => {
  postgres = await new PostgreSqlContainer("postgres:16-alpine").start();
  execFileSync("npm", ["run", "db:migrate"], {
    env: { ...process.env, DATABASE_URL: postgres.getConnectionUri() },
    stdio: "pipe",
  });
  await startServer();
}, 120_000);

afterAll(async () => {
  try {
    await stopServer();
  } finally {
    await postgres?.stop();
  }
}, 30_000);

async function api(path: string, token?: string, body?: object) {
  const response = await fetch(origin + "/api/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, data: await response.json() };
}

async function roomToken() {
  const created = await api("rooms", undefined, {});
  expect(created.status).toBe(201);
  return created.data.token as string;
}

async function addCharacter(dm: string, name: string) {
  const created = await api("characters", dm, { name });
  expect(created.status).toBe(201);
  return created.data as { token: string; character: { id: string; name: string } };
}

test("DM and player recover their respective views after server restart", async () => {
  const dm = await roomToken();
  const player = await addCharacter(dm, "Mira");

  await stopServer();
  await startServer();

  expect(await api("session", dm)).toEqual({
    status: 200,
    data: { role: "dm", characters: [{ ...player.character, effects: [] }] },
  });
  expect(await api("session", player.token)).toEqual({
    status: 200,
    data: { role: "player", character: { ...player.character, effects: [] } },
  });
  expect(await database.room.findUnique({ where: { dmDigest: dm } })).toBeNull();
  expect(await database.character.findUnique({ where: { inviteDigest: player.token } })).toBeNull();
});

test("credentials cannot read another character or change another room", async () => {
  const dm = await roomToken();
  const otherDm = await roomToken();
  const first = await addCharacter(dm, "Mira");
  await addCharacter(dm, "Joren");
  const other = await addCharacter(otherDm, "Vex");

  expect(await api("session?characterId=" + other.character.id, first.token)).toEqual({
    status: 200,
    data: { role: "player", character: { ...first.character, effects: [] } },
  });
  expect((await api("session", otherDm)).data.characters).toEqual([{ ...other.character, effects: [] }]);
  expect((await api("session")).status).toBe(401);
  expect((await api("characters", first.token, { name: "Unauthorized" })).status).toBe(403);
  expect((await api("characters", undefined, { name: "Unauthorized" })).status).toBe(403);
  expect((await api("characters", dm, { name: "   " })).status).toBe(400);
  expect(await database.character.count({ where: { name: "Unauthorized" } })).toBe(0);
});

test("records only confirmed valid effects and scopes them to the intended character", async () => {
  const dm = await roomToken();
  const outsider = await roomToken();
  const { character, token } = await addCharacter(dm, "Tamsin");
  const sibling = await addCharacter(dm, "Orin");
  const route = "characters/" + character.id + "/effects/";
  const result = { category: "long", roll: 46, duration: 20 };
  const preview = await api(route + "preview", dm, result);
  expect(preview.status).toBe(200);
  const record = { ...result, recordId: preview.data.recordId };
  expect((await api("session", token)).data.character.effects).toEqual([]);
  expect((await api(route + "record", token, record)).status).toBe(403);
  expect((await api(route + "record", outsider, record)).status).toBe(403);
  expect((await api(route + "record", dm, { ...record, duration: 15 })).status).toBe(400);
  expect((await api(route + "record", dm, { ...record, roll: 101 })).status).toBe(400);
  const saves = await Promise.all([api(route + "record", dm, record), api(route + "record", dm, record)]);
  expect(saves.map(({ status }) => status)).toEqual([201, 201]);
  expect((await api(route + "record", dm, { ...record, duration: 30 })).status).toBe(409);
  expect((await api("session", token)).data.character.effects).toEqual([
    expect.objectContaining({ ...result, resolution: null }),
  ]);
  expect((await api("session", sibling.token)).data.character.effects).toEqual([]);
});

test("resolves effects once, preserves history, and ignores elapsed wall-clock time", async () => {
  const dm = await roomToken();
  const otherDm = await roomToken();
  const { character, token } = await addCharacter(dm, "Ivo");
  const route = "characters/" + character.id + "/effects/record";
  await api(route, dm, { category: "short", roll: 1, duration: 1, recordId: randomUUID() });
  await api(route, dm, { category: "indefinite", roll: 3, recordId: randomUUID() });
  await api(route, dm, { category: "long", roll: 90, duration: 10, recordId: randomUUID() });
  const effects = (await api("session", token)).data.character.effects;
  const effectId = (category: string) => effects.find((effect: { category: string }) => effect.category === category).id;
  const resolve = (category: string, credential: string, resolution: string) =>
    api("effects/" + effectId(category) + "/resolve", credential, { resolution });
  expect((await resolve("short", otherDm, "expired")).status).toBe(409);
  expect((await resolve("indefinite", dm, "expired")).status).toBe(409);
  const attempts = await Promise.all([resolve("short", dm, "expired"), resolve("short", dm, "expired")]);
  expect(attempts.map(({ status }) => status).sort()).toEqual([200, 409]);
  expect((await resolve("indefinite", dm, "cured")).status).toBe(200);
  await database.effect.update({ where: { id: effectId("long") }, data: { recordedAt: new Date(0) } });
  await stopServer();
  await startServer();
  expect((await api("session", token)).data.character.effects).toEqual(expect.arrayContaining([
    expect.objectContaining({ category: "short", resolution: "expired", duration: 1 }),
    expect.objectContaining({ category: "indefinite", resolution: "cured", duration: null }),
    expect.objectContaining({ category: "long", resolution: null, duration: 10 }),
  ]));
});

test("DM records and resolves effects visible in a separate player browser", async () => {
  const browser = await chromium.launch();
  try {
    const dmContext = await browser.newContext();
    const playerContext = await browser.newContext();
    const dm = await dmContext.newPage();
    const player = await playerContext.newPage();
    await dm.goto(origin);
    await dm.getByRole("button", { name: "Create a room" }).click();
    await dm.getByLabel("Character name").fill("Neris");
    await dm.getByRole("button", { name: "Add character" }).click();
    const invitation = dm.locator("#invite-link");
    await browserExpect(invitation).toBeVisible();
    await player.route("**/api/session", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 5500));
      await route.continue();
    });
    await player.goto(await invitation.inputValue());
    await browserExpect(player.getByRole("heading", { name: "Neris" })).toBeVisible({ timeout: 8000 });
    await player.unrouteAll({ behavior: "wait" });
    await browserExpect(player.getByText("No active effects.")).toBeVisible();

    await dm.getByLabel("d100 result (blank to roll)", { exact: true }).fill("1");
    await dm.getByLabel("Minutes (blank to roll)", { exact: true }).fill("2");
    await dm.getByRole("button", { name: "Preview effect" }).click();
    await browserExpect(dm.getByText(/d100 1 · 2 min/)).toBeVisible();
    await browserExpect(player.getByText("No active effects.")).toBeVisible();
    await dm.getByRole("button", { name: "Record effect" }).click();
    await browserExpect(player.getByText(/d100 1 · 2 min/)).toBeVisible({ timeout: 10_000 });
    await dm.getByRole("button", { name: "Mark expired" }).click();
    await browserExpect(player.getByText(/\(expired\)/)).toBeVisible({ timeout: 10_000 });
    await browserExpect(player.getByText("No active effects.")).toBeVisible();
  } finally {
    await browser.close();
  }
}, 30_000);
