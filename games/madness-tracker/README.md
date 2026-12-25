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

Run `npm run test:integration` with Docker running. Tests start their own Postgres container and apply the migrations.
