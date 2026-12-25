import { createHash, randomBytes, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import express from "express";
import type { PrismaClient } from "@prisma/client";
import { isCategory, prepareEffect } from "./rules.js";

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

  function credential(request: express.Request) {
    const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.get("Authorization") ?? "")?.[1];
    return token ? digest(token) : null;
  }

  async function dmRoom(request: express.Request) {
    const key = credential(request);
    if (!key) return null;
    return database.room.findUnique({ where: { dmDigest: key }, select: { id: true } });
  }

  app.post("/api/rooms", api(async (_request, response) => {
    const token = createToken();
    await database.room.create({ data: { dmDigest: digest(token) } });
    response.status(201).json({ token });
  }));

  app.get("/api/session", api(async (request, response) => {
    const key = credential(request);
    if (key) {
      const room = await database.room.findUnique({
        where: { dmDigest: key },
        select: { characters: { select: {
          ...characterView,
          effects: { ...characterView.effects, orderBy: [...characterView.effects.orderBy] },
        }, orderBy: [{ name: "asc" }, { id: "asc" }] } },
      });
      if (room) {
        response.json({ role: "dm", characters: room.characters });
        return;
      }
      const character = await database.character.findUnique({
        where: { inviteDigest: key },
        select: {
          ...characterView,
          effects: { ...characterView.effects, orderBy: [...characterView.effects.orderBy] },
        },
      });
      if (character) {
        response.json({ role: "player", character });
        return;
      }
    }
    response.status(401).json({ error: "This room or character link is invalid." });
  }));

  app.post("/api/characters", api(async (request, response) => {
    const room = await dmRoom(request);
    if (!room) {
      response.status(403).json({ error: "A DM link is required to add characters." });
      return;
    }
    const name = typeof request.body?.name === "string" ? request.body.name.trim() : "";
    if (!name || name.length > 80) {
      response.status(400).json({ error: "Enter a character name of 1 to 80 characters." });
      return;
    }
    const token = createToken();
    const character = await database.character.create({
      data: { roomId: room.id, name, inviteDigest: digest(token) },
      select: characterFields,
    });
    response.status(201).json({ character, token });
  }));

  app.post("/api/characters/:characterId/effects/:mode(preview|record)", api(async (request, response) => {
    const room = await dmRoom(request);
    const character = room && await database.character.findFirst({
      where: { id: request.params.characterId, roomId: room.id },
      select: { id: true },
    });
    if (!character) {
      response.status(403).json({ error: "A DM link for this character’s room is required." });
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
      response.status(403).json({ error: "A DM link is required to resolve effects." });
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
