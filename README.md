# BSharp Karaoke Studio

Create karaoke music videos from an audio file, lyrics, and images or videos. Each project is compiled into an HTML canvas film that uses the SingAlong lyric engine.

## Local database

This app uses the existing PostgreSQL 17 server and a dedicated database:

- Server: `localhost:5432` (`PostgreSQL 17` in pgAdmin)
- Database: `bsharp_karaoke`
- Role: `bsharp_karaoke`

Refresh pgAdmin and open **PostgreSQL 17 → Databases → bsharp_karaoke**.

## First-time setup

From the project root:

```bash
npm install
npm run db:migrate
npm run db:seed
```

PostgreSQL 17 must already be running on `localhost:5432`.

## Start frontend and backend

Use a separate terminal for each process. Leave the terminal open while the process is running.

1. Start the backend API:

```bash
cd /Users/VT2/development/BSharpKaraoke
npm run dev:api
```

Wait until it prints that it is listening on port `4000`.

2. Start the background worker (needed for stem separation, lyric generation, Grok production, and MP4 export):

```bash
cd /Users/VT2/development/BSharpKaraoke
npm run dev:worker
```

Wait until it prints `BSharp worker started`.

3. Start the frontend:

```bash
cd /Users/VT2/development/BSharpKaraoke
npm run dev:web
```

Wait until Vite prints `Local: http://localhost:5174/`.

Then open:

- Studio: http://localhost:5174
- API: http://localhost:4000
- Admin login is in `.env` as `ADMIN_EMAIL` / `ADMIN_PASSWORD`
- Test user login is in `.env` as `TEST_USER_EMAIL` / `TEST_USER_PASSWORD`

To start API, worker, and frontend together in one terminal:

```bash
cd /Users/VT2/development/BSharpKaraoke
npm run dev
```

## Stop frontend and backend

In each terminal that is running a process, press `Ctrl+C`.

If a process is still holding a port, stop it by port:

```bash
# frontend
lsof -nP -iTCP:5174 -sTCP:LISTEN
kill <PID>

# backend API
lsof -nP -iTCP:4000 -sTCP:LISTEN
kill <PID>
```

Replace `<PID>` with the number in the `PID` column. The worker does not use its own port; stop it with `Ctrl+C` in its terminal, or:

```bash
pkill -f "@bsharp/worker"
```

Docker Desktop can run the same stack later with `docker compose up --build`. Local Compose talks to host Postgres through `host.docker.internal`.

## Notes

- Open a project and follow the wizard: upload the vocal and instrumental stems, add pictures, paste lyrics if you have them, produce with Grok, then preview and export.
- Put your xAI key in `.env` as `XAI_API_KEY`. Grok codes the karaoke music video from the chosen template and lyric style.
- Each Grok call is recorded in the credit ledger. Users start with `DEFAULT_MONTHLY_CREDITS` (500). One credit equals `$0.01` of Grok spend, rounded up.
- Step 1 requires a vocal stem and an instrumental stem. Preview and export play the instrumental. Lyric timing uses the vocal.
- Lyric timing uses `whisper-cli` and `data/models/ggml-small.bin`.
- Project JSON, lyrics, versions, and film code live in Postgres. Songs, stems, pictures, clips, and MP4 exports stay on disk under `data/users/.../projects/.../assets`.
- After each save or rebuild, the studio compiles a static `karaoke.html` into the project folder and serves that file for preview.
- Export uses Playwright + ffmpeg on the worker and writes an MP4.
