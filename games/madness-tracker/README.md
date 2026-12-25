# Madness Tracker

A private browser companion for tabletop play. The DM creates a room and sends each player their character invitation.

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

Open http://localhost:3000. Save the DM return link and share each character link privately. Anyone who holds a link can use its permissions. Use HTTPS when hosting for other players.

The DM can preview a madness effect before recording it. Leave the result or duration field blank to roll it. To end an effect, mark it expired or cured. The character’s history retains the original result and duration. The tracker follows the [2014 Madness rules](https://roll20.net/compendium/dnd5e/Madness#content).

Run `npm test` for the rules tests. For the Postgres and browser tests, start Docker, install Chromium with `npm exec -- playwright install chromium`, and run `npm run test:integration`. The suite starts a separate database and applies the migrations.
