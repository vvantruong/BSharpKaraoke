# BSharp Karaoke Studio

Create karaoke videos from audio stems, lyrics, and images or videos. The studio shows a live preview above a timeline, and everything on the timeline can be dragged.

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

PostgreSQL 17 and `ffmpeg` must be available. MP4 export uses Playwright's Chromium if it is installed, otherwise Google Chrome or Edge.

For accurate lyric timing, set up the aligner once (needs [uv](https://docs.astral.sh/uv/); it downloads a few GB of models):

```bash
npm run setup:aligner
```

Without it, timing falls back to `whisper-cli`, which is rougher.

## Start frontend and backend

Use a separate terminal for each process. Leave the terminal open while the process is running.

1. Start the backend API:

```bash
cd /Users/VT2/development/BSharpKaraoke
npm run dev:api
```

Wait until it prints that it is listening on port `4000`.

2. Start the background worker (needed for stem separation, lyric timing, AI features, and MP4 export):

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

## Making a video

1. **Audio**: add a backing track and a vocal stem, or upload the mixed song and split it.
2. **Lyrics**: paste them from anywhere. Chords, credits and timestamps are removed and each word is timed to the vocal. With no lyrics, the studio can listen and write them down.
3. **Fix the words**: drag words between lines, drag lines to reorder, slide or trim words on the timeline, double-click to retype, or tap the timing in with the space bar.
4. **Backgrounds**: drop in images and videos. "Arrange for me" cuts them to the song. Drag onto a scene to swap, drag a cut to move it.
5. **Style** and **Equalizer**: seven looks, five lyric animations, seven equalizer effects, colours and fonts.
6. **Export**: 1080p MP4 with the backing track as sound. You can keep editing while it renders.

## Notes

- AI features need an xAI key in `.env` as `XAI_API_KEY`: reading messy lyric sheets and directing a custom film. Without it, built-in rules clean the lyrics and everything else works.
- Each Grok call is recorded in the credit ledger. Users start with `DEFAULT_MONTHLY_CREDITS` (500). One credit equals `$0.01` of Grok spend, rounded up.
- Lyric timing uses forced alignment with Meta's MMS model (`apps/worker/aligner`). **Its weights are licensed CC-BY-NC 4.0, for non-commercial use only.** Replace the model before charging for this app.
- Transcription uses Whisper large-v3.
- Project settings, lyrics, versions, and film code live in Postgres. Songs, stems, pictures, clips, and exports stay on disk under `data/users/.../projects/...`.
- The preview and the export draw with the same code in `packages/karaoke-runtime`, so they match.
