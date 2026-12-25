# Madness Tracker

A private browser companion for tabletop play. The DM creates a room and shares its join link. Each player joins with a username, which creates their character on first use.

From this directory, with Node 22 and Docker running:

```sh
cp .env.example .env
docker compose up -d
npm ci
npm exec -- prisma generate
npm run db:migrate
npm run build
npm start
```

Open http://localhost:3000. Save the DM password when creating the room. Returning DMs enter their username and password. Players can resume an offline character with the room code and its exact username, so share the link privately. Use HTTPS when hosting for other players.

The DM roster shows who's connected. Players receive effect updates as they happen. After a brief connection loss, the tracker reconnects and shows the latest state. If the session expires, join again using the same username.

The DM can preview a madness effect before recording it. Leave the result or duration field blank to roll it. To end an effect, mark it expired or cured. The character’s history retains the original result and duration. The tracker follows the [2014 Madness rules](https://roll20.net/compendium/dnd5e/Madness#content).

Run `npm test` for the rules tests. For the Postgres and browser tests, start Docker, install Chromium with `npm exec -- playwright install chromium`, and run `npm run test:integration`. The suite starts a separate database and applies the migrations.

Back up the tracker database with `pg_dump` before applying the room-code migration. The migration clears old rooms, characters and effects and expires all invitation links. To roll back, stop the tracker, restore the pre-migration backup into a clean database and deploy the previous tracker build against that database.
