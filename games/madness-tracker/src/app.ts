import { createHash, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import express from "express";
import type { PrismaClient } from "@prisma/client";

const createToken = () => randomBytes(32).toString("base64url");
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
const characterFields = { id: true, name: true } as const;

export function createApp(database: PrismaClient) {
  const app = express();
  app.disable("x-powered-by");
  app.use("/api", (_request, response, next) => {
    response.set("Cache-Control", "no-store");
    next();
  });
  app.use(express.json({ limit: "4kb" }));
  app.use(express.static("public"));
  app.get("/app.js", (_request, response) => {
    response.sendFile(fileURLToPath(new URL("./browser.js", import.meta.url)));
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
        select: { characters: { select: characterFields, orderBy: [{ name: "asc" }, { id: "asc" }] } },
      });
      if (room) {
        response.json({ role: "dm", characters: room.characters });
        return;
      }
      const character = await database.character.findUnique({
        where: { inviteDigest: key },
        select: characterFields,
      });
      if (character) {
        response.json({ role: "player", character });
        return;
      }
    }
    response.status(401).json({ error: "This room or character link is invalid." });
  }));

  app.post("/api/characters", api(async (request, response) => {
    const key = credential(request);
    const room = key && await database.room.findUnique({
      where: { dmDigest: key },
      select: { id: true },
    });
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
