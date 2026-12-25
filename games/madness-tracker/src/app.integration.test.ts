import { execFileSync } from "node:child_process";
import { once } from "node:events";
import type { Server } from "node:http";
import { PrismaClient } from "@prisma/client";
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
    data: { role: "dm", characters: [player.character] },
  });
  expect(await api("session", player.token)).toEqual({
    status: 200,
    data: { role: "player", character: player.character },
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
    data: { role: "player", character: first.character },
  });
  expect((await api("session", otherDm)).data.characters).toEqual([other.character]);
  expect((await api("session")).status).toBe(401);
  expect((await api("characters", first.token, { name: "Unauthorized" })).status).toBe(403);
  expect((await api("characters", undefined, { name: "Unauthorized" })).status).toBe(403);
  expect((await api("characters", dm, { name: "   " })).status).toBe(400);
  expect(await database.character.count({ where: { name: "Unauthorized" } })).toBe(0);
});
