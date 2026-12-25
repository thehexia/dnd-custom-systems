import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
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

const rooms = new Map<string, { code: string; password: string }>();

async function roomToken() {
  const created = await api("rooms", undefined, { username: "DM" });
  expect(created.status).toBe(201);
  const { token, code, password } = created.data;
  expect(code).toMatch(/^[23456789A-HJ-NP-Z]{6}$/);
  expect(password).toHaveLength(10);
  rooms.set(token, { code, password });
  return token as string;
}

function join(dm: string, username: string, password?: string) {
  return api("rooms/join", undefined, { code: rooms.get(dm)!.code, username, password });
}

async function addCharacter(dm: string, name: string) {
  const joined = await join(dm, name);
  expect(joined.status).toBe(200);
  const { token } = joined.data;
  const { id } = (await api("session", token)).data.character;
  return { token, character: { id, name } };
}

test("DM and player recover their respective views after server restart", async () => {
  const dm = await roomToken();
  const player = await addCharacter(dm, "Mira");
  const { code, password } = rooms.get(dm)!;
  const row = await database.room.findUniqueOrThrow({ where: { code } });
  expect(row.passwordHash).not.toBe(password);
  await stopServer();
  await startServer();

  expect((await api("session", dm)).status).toBe(401);
  expect((await join(dm, "DM")).status).toBe(403);
  expect((await join(dm, "DM", "aaaaaaaaaa")).status).toBe(403);
  const returnedDm = await join(dm, "DM", password);
  const returnedPlayer = await join(dm, "Mira");
  expect(returnedDm.data).not.toHaveProperty("password");
  expect(await api("session", returnedDm.data.token)).toEqual({
    status: 200,
    data: { role: "dm", characters: [{ ...player.character, effects: [], connected: false }] },
  });
  expect(await api("session", returnedPlayer.data.token)).toEqual({
    status: 200,
    data: { role: "player", character: { ...player.character, effects: [] } },
  });
});

test("retires populated legacy rooms and rejects legacy credentials", async () => {
  const legacy = "a".repeat(43);
  const runSql = async (sql: string, db = "legacy") => {
    const result = await postgres.exec(["psql", "-U", postgres.getUsername(), "-d", db, "-v", "ON_ERROR_STOP=1", "-Atc", sql]);
    expect(result.exitCode, result.output).toBe(0);
    return result.output.trim();
  };
  await runSql("CREATE DATABASE legacy", postgres.getDatabase());
  const migration = (name: string) => readFileSync(
    new URL("../prisma/migrations/" + name + "/migration.sql", import.meta.url), "utf8",
  );
  await runSql(migration("20261224000000_rooms"));
  await runSql(migration("20261224001000_effects"));
  await runSql(`
    INSERT INTO "Room" VALUES ('old-room', '${legacy}');
    INSERT INTO "Character" VALUES ('old-character', 'old-room', 'Old player', '${legacy}');
    INSERT INTO "Effect" ("id", "characterId", "category", "roll", "description")
      VALUES ('old-effect', 'old-character', 'indefinite', 1, 'Old effect');
  `);
  await runSql(migration("20261225020000_room_codes"));
  expect(await runSql(`SELECT (SELECT count(*) FROM "Room"), (SELECT count(*) FROM "Character"),
    (SELECT count(*) FROM "Effect")`)).toBe("0|0|0");
  expect((await api("session", legacy)).status).toBe(401);
});

test("claims a username only once and releases it on leave", async () => {
  const dm = await roomToken();
  const joins = await Promise.all([join(dm, "Mira"), join(dm, "Mira")]);
  expect(joins.map(({ status }) => status).sort()).toEqual([200, 409]);
  const { token } = joins.find(({ status }) => status === 200)!.data;
  const previous = (await api("session", token)).data;
  const left = await fetch(origin + "/api/session/leave", {
    method: "POST", headers: { Authorization: "Bearer " + token },
  });
  expect(left.status).toBe(204);
  expect((await api("session", token)).status).toBe(401);
  const returned = await join(dm, "Mira");
  expect((await api("session", returned.data.token)).data).toEqual(previous);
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
  expect((await api("session", otherDm)).data.characters).toEqual([{ ...other.character, effects: [], connected: false }]);
  expect((await api("session")).status).toBe(401);
  expect((await api("characters/" + other.character.id + "/effects/preview", first.token, {})).status).toBe(403);
  expect((await join(dm, "   ")).status).toBe(400);
  expect((await api("rooms/join", undefined, { code: "ZZZZZZ", username: "Unauthorized" })).status).toBe(404);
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
  const returned = await join(dm, "Ivo");
  expect((await api("session", returned.data.token)).data.character.effects).toEqual(expect.arrayContaining([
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
    await dm.getByLabel("DM username", { exact: true }).fill("Keeper");
    await dm.getByRole("button", { name: "Create a room" }).click();
    const invitation = dm.locator("#join-link");
    await browserExpect(invitation).toBeVisible();
    await browserExpect(dm.getByLabel("New DM password")).toHaveValue(/^[A-Za-z2-9]{10}$/);
    await player.goto(await invitation.inputValue());
    await player.getByLabel("Username", { exact: true }).fill("Neris");
    await player.getByRole("button", { name: "Join room" }).click();
    await browserExpect(player.getByRole("heading", { name: "Neris" })).toBeVisible({ timeout: 8000 });
    await browserExpect(dm.getByText("Online", { exact: true })).toBeVisible();
    await player.getByRole("button", { name: "Leave room" }).click();
    await browserExpect(dm.getByText("Offline", { exact: true })).toBeVisible();
    await browserExpect(player.getByLabel("Username", { exact: true })).toHaveValue("Neris");
    await player.getByRole("button", { name: "Join room" }).click();
    await browserExpect(player.getByRole("heading", { name: "Neris" })).toBeVisible();
    await browserExpect(player.getByText("No active effects.")).toBeVisible();

    await dm.getByLabel("d100 result (blank to roll)", { exact: true }).fill("1");
    await dm.getByLabel("Minutes (blank to roll)", { exact: true }).fill("2");
    await dm.getByRole("button", { name: "Preview effect" }).click();
    await browserExpect(dm.getByText(/d100 1 · 2 min/)).toBeVisible();
    await browserExpect(player.getByText("No active effects.")).toBeVisible();
    await dm.getByRole("button", { name: "Record effect" }).click();
    await browserExpect(player.getByText(/d100 1 · 2 min/)).toBeVisible({ timeout: 3_000 });
    await dm.getByRole("button", { name: "Mark expired" }).click();
    await browserExpect(player.getByText(/\(expired\)/)).toBeVisible({ timeout: 3_000 });
    await browserExpect(player.getByText("No active effects.")).toBeVisible();
  } finally {
    await browser.close();
  }
}, 30_000);

type Snapshot = { role: string; character?: { effects: { id: string }[] }; characters?: { connected: boolean }[] };

async function subscribe(token: string) {
  const controller = new AbortController();
  const response = await fetch(origin + "/api/session/events", {
    headers: { Authorization: "Bearer " + token }, signal: controller.signal,
  });
  expect(response.status).toBe(200);
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  return {
    close: () => controller.abort(),
    async next(): Promise<Snapshot> {
      while (true) {
        const boundary = buffer.indexOf("\n\n");
        if (boundary !== -1) {
          const frame = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          if (frame.startsWith("data: ")) return JSON.parse(frame.slice(6));
        } else {
          const { value, done } = await reader.read();
          if (done) throw new Error("Stream closed before the expected snapshot");
          buffer += value;
        }
      }
    },
  };
}

test("stream reconnect restores missed changes without leaking them to other streams", async () => {
  const dm = await roomToken();
  const first = await addCharacter(dm, "Mira");
  const sibling = await addCharacter(dm, "Tamsin");
  const other = await addCharacter(await roomToken(), "Mira");
  const dmStream = await subscribe(dm);
  const siblingStream = await subscribe(sibling.token);
  const outsiderStream = await subscribe(other.token);
  const firstStream = await subscribe(first.token);
  let resumed: Awaited<ReturnType<typeof subscribe>> | undefined;
  try {
    await dmStream.next();
    await siblingStream.next();
    await outsiderStream.next();
    expect((await firstStream.next()).character?.effects).toEqual([]);
    let view = await dmStream.next();
    while (!view.characters?.every((entry) => entry.connected)) view = await dmStream.next();

    firstStream.close();
    view = await dmStream.next();
    while (view.characters?.[0].connected) view = await dmStream.next();
    expect(view.characters?.map((entry) => entry.connected)).toEqual([false, true]);
    const id = randomUUID();
    const route = "characters/" + first.character.id + "/effects/record";
    const effect = { category: "short", roll: 1, duration: 2, recordId: id };
    expect((await api(route, dm, effect)).status).toBe(201);
    expect((await api(route, dm, effect)).status).toBe(201);

    resumed = await subscribe(first.token);
    expect((await resumed.next()).character?.effects).toEqual([expect.objectContaining({ id })]);
    const leaked = await Promise.race([
      siblingStream.next(), outsiderStream.next(),
      new Promise((resolve) => setTimeout(() => resolve(null), 300)),
    ]);
    expect(leaked).toBeNull();
  } finally {
    firstStream.close();
    resumed?.close();
    siblingStream.close();
    outsiderStream.close();
    dmStream.close();
  }
}, 10_000);
