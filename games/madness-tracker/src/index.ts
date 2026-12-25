import { PrismaClient } from "@prisma/client";
import { createApp } from "./app.js";

const database = new PrismaClient();
const port = Number(process.env.PORT ?? 3000);
const server = createApp(database).listen(port, () => {
  console.log("Madness Tracker listening on port", port);
});

function stop() {
  server.close(() => { void database.$disconnect(); });
  server.closeAllConnections();
}

process.once("SIGTERM", stop);
process.once("SIGINT", stop);
