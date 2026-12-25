import { createHash, randomBytes, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import express from "express";
import { Prisma, type PrismaClient } from "@prisma/client";
import { isCategory, prepareEffect } from "./rules.js";

import { hashPassword, roomCode, roomPassword, verifyPassword } from "./roomCredentials.js";

const createToken = () => randomBytes(32).toString("base64url");
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
const characterFields = { id: true, name: true } as const;
const characterView = {
  ...characterFields,
  effects: {
    orderBy: [{ recordedAt: "desc" }, { id: "desc" }],
    select: { id: true, category: true, roll: true, description: true, duration: true, resolution: true, resolvedAt: true },
  },
} as const;

export function createApp(database: PrismaClient) {
  const app = express();
  app.disable("x-powered-by");
  app.use("/api", (_request, response, next) => {
    response.set("Cache-Control", "no-store");
    next();
  });
  app.use(express.json({ limit: "4kb" }));
  app.use(express.static(fileURLToPath(new URL("../public", import.meta.url))));
  app.get("/app.js", (_request, response) => {
    response.sendFile(fileURLToPath(new URL("../dist/browser.js", import.meta.url)));
  });

  function api(handler: express.RequestHandler): express.RequestHandler {
    return (request, response, next) => {
      Promise.resolve(handler(request, response, next)).catch(next);
    };
  }

  type Identity = { roomId: string; name: string; characterId?: string };
  type Session = Identity & { expiresAt: number };
  const sessions = new Map<string, Session>();
  const leaseDuration = 60_000;

  function session(request: express.Request): Session | undefined {
    const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.get("Authorization") ?? "")?.[1];
    const active = token && sessions.get(digest(token));
    if (!active || active.expiresAt <= Date.now()) return undefined;
    active.expiresAt = Date.now() + leaseDuration;
    return active;
  }

  function issueSession(identity: Identity) {
    for (const [key, active] of sessions) {
      if (active.expiresAt <= Date.now()) sessions.delete(key);
      else if (active.roomId === identity.roomId && active.name === identity.name) return null;
    }
    const token = createToken();
    sessions.set(digest(token), { ...identity, expiresAt: Date.now() + leaseDuration });
    return token;
  }

  function dmRoom(request: express.Request) {
    const active = session(request);
    return active && !active.characterId ? { id: active.roomId } : null;
  }

  const username = (value: unknown) => typeof value === "string" ? value.trim() : "";

  app.post("/api/rooms", api(async (request, response) => {
    const name = username(request.body?.username);
    if (!name || name.length > 80) {
      response.status(400).json({ error: "Enter a username of 1 to 80 characters." });
      return;
    }
    const password = roomPassword();
    const passwordHash = await hashPassword(password);
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const room = await database.room.create({ data: { code: roomCode(), dmName: name, passwordHash } });
        const token = issueSession({ roomId: room.id, name });
        response.status(201).json({ token, code: room.code, password });
        return;
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
      }
    }
    response.status(503).json({ error: "Could not reserve a room code. Try again." });
  }));

  app.post("/api/rooms/join", api(async (request, response) => {
    const name = username(request.body?.username);
    const code = username(request.body?.code).toUpperCase();
    if (!name || name.length > 80 || !/^[23456789A-HJ-NP-Z]{6}$/.test(code)) {
      response.status(400).json({ error: "Enter a valid room code and username." });
      return;
    }
    const room = await database.room.findUnique({ where: { code } });
    if (!room) {
      response.status(404).json({ error: "Room not found." });
      return;
    }

    const identity: Identity = { roomId: room.id, name };
    if (name === room.dmName) {
      const password = request.body?.password;
      if (typeof password !== "string" || password.length !== 10 ||
          !await verifyPassword(password, room.passwordHash)) {
        response.status(403).json({ error: "Enter the DM password to return as this username." });
        return;
      }
    } else {
      await database.character.createMany({
        data: [{ roomId: room.id, name }],
        skipDuplicates: true,
      });
      const character = await database.character.findUniqueOrThrow({
        where: { roomId_name: { roomId: room.id, name } },
        select: characterFields,
      });
      identity.characterId = character.id;
    }
    const token = issueSession(identity);
    if (!token) {
      response.status(409).json({ error: "This username is already connected." });
      return;
    }
    response.json({ token, code });
  }));

  app.post("/api/session/leave", (request, response) => {
    const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.get("Authorization") ?? "")?.[1];
    if (token) sessions.delete(digest(token));
    response.sendStatus(204);
  });

  app.get("/api/session", api(async (request, response) => {
    const active = session(request);
    const select = {
      ...characterView,
      effects: { ...characterView.effects, orderBy: [...characterView.effects.orderBy] },
    };
    if (active?.characterId) {
      const character = await database.character.findUnique({ where: { id: active.characterId }, select });
      if (character) {
        response.json({ role: "player", character });
        return;
      }
    } else if (active) {
      const characters = await database.character.findMany({
        where: { roomId: active.roomId }, select, orderBy: [{ name: "asc" }, { id: "asc" }],
      });
      response.json({ role: "dm", characters });
      return;
    }
    response.status(401).json({ error: "Your session expired. Join the room again." });
  }));

  app.post("/api/characters/:characterId/effects/:mode(preview|record)", api(async (request, response) => {
    const room = await dmRoom(request);
    const character = room && await database.character.findFirst({
      where: { id: request.params.characterId, roomId: room.id },
      select: { id: true },
    });
    if (!character) {
      response.status(403).json({ error: "DM access for this character’s room is required." });
      return;
    }
    const { category, roll, duration, recordId } = request.body ?? {};
    const recording = request.params.mode === "record";
    if (!isCategory(category) || (recording && (roll === undefined || (category !== "indefinite" && duration === undefined)))) {
      response.status(400).json({ error: "Choose a category and confirm the table result and applicable duration." });
      return;
    }
    if (recording && (typeof recordId !== "string" || !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(recordId))) {
      response.status(400).json({ error: "Preview the effect before recording it." });
      return;
    }

    try {
      const effect = prepareEffect(category, roll, duration);
      if (!recording) {
        response.json({ ...effect, recordId: randomUUID() });
        return;
      }
      await database.effect.createMany({
        data: [{ id: recordId, ...effect, characterId: character.id }],
        skipDuplicates: true,
      });
      const record = await database.effect.findUniqueOrThrow({ where: { id: recordId } });
      if (record.characterId !== character.id || record.category !== effect.category ||
          record.roll !== effect.roll || record.duration !== effect.duration) {
        response.status(409).json({ error: "This preview was already recorded. Preview the new effect before recording it." });
        return;
      }
      response.status(201).json({ recorded: true });
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      response.status(400).json({ error: error.message });
    }
  }));

  app.post("/api/effects/:effectId/resolve", api(async (request, response) => {
    const room = await dmRoom(request);
    if (!room) {
      response.status(403).json({ error: "DM access is required to resolve effects." });
      return;
    }
    const resolution = request.body?.resolution;
    if (resolution !== "expired" && resolution !== "cured") {
      response.status(400).json({ error: "Choose expired or cured." });
      return;
    }
    const update = await database.effect.updateMany({
      where: {
        id: request.params.effectId,
        character: { roomId: room.id },
        resolution: null,
        ...(resolution === "expired" ? { category: { not: "indefinite" } } : {}),
      },
      data: { resolution, resolvedAt: new Date() },
    });
    if (!update.count) {
      response.status(409).json({ error: "This effect cannot be resolved with that action." });
      return;
    }
    response.json({ resolution });
  }));

  const handleError: express.ErrorRequestHandler = (error, _request, response, _next) => {
    if (error.status === 400 || error.status === 413) {
      response.status(error.status).json({ error: "The request body is invalid." });
      return;
    }
    response.status(500).json({ error: "The tracker could not complete that request." });
  };
  app.use(handleError);
  return app;
}
