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

To start the API, worker, frontend and agent service together in one terminal:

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
5. **Style** and **Equalizer**: 18 background looks (including Blank, a plain colour or gradient), five lyric animations, seven equalizer effects, star dust, colours and fonts. The title card takes a credits line. Your name and logo go on the progress bar, with your colours and one of 15 animated riders, and on an optional watermark in any corner. It fills the intro and any break of 7 seconds or more, a lead-in bar cues the first word after a shorter pause, and upcoming lines show ahead of the voice.
6. **Export**: 1080p MP4 with the backing track as sound. You can keep editing while it renders.

### Versions in other keys

**Add version**, above the editor, makes another key of the same song. A version keeps only its subtitle and its audio. Lyrics, timing, backgrounds, style and equalizer are read from the original, so editing the original changes every version. Its backing track must be the same length as the original: change the pitch, not the speed. The studio refuses a file that is more than half a second off, warns when one seems to start early or late, and marks versions to check if the original's backing track is replaced. The export window makes one version or all of them, one at a time. After updating from an older version, run `npm run db:migrate` once.

## Agents

`apps/agent` lets an outside agent, such as a Grok Bot, make videos with the same steps you use in the studio. It is an MCP server at `http://localhost:4100/mcp` and starts with `npm run dev`, or alone with `npm run dev:agent`. After updating from an older version, run `npm run db:migrate` once.

- **Key**: create one under your profile, in **Bot access**. The agent sends it as `Authorization: Bearer <key>`. Removing the key also ends its file links.
- **Media folder**: `media/` holds your own files, with a subfolder for each project that the app creates for you. You can also make a folder first and ask the agent to start a song from it. Files at the top of `media/`, such as a logo, can be used in any song. Agents can list this folder, read lyric files and copy files into a song. They cannot change it. Set `MEDIA_DIR` in `.env` to keep it somewhere else.
- **Guide**: [`media/BOT-GUIDE.md`](media/BOT-GUIDE.md) teaches a Bot the whole job. It sits in the media folder because that is the only folder agents can read. Update it when the tools change.
- **Exports**: agents prepare songs and versions and draw preview frames. Only you can export.
- **Reach**: a key covers every song in its account. Agents cannot delete songs, run the AI director, use admin pages or change the account.
- **Edits**: every edit names the revision it was based on and is refused if the song changed since. An open studio picks up agent edits within a few seconds.
- **Files**: agents send and fetch files through signed links. Upload links work once, for an hour. Download links last a day.
- **Jobs**: the worker runs one job at a time, and jobs started in the studio go before an agent's.
- **Outside access**: the service only listens on this computer. A Cloudflare tunnel named `bsharp-karaoke` lets cloud agents in at `https://karaoke.8thwonderalgo.win/mcp`. It leads to port 4100 only, never the studio or its API. Its settings are in `~/.cloudflared/bsharp-karaoke.yml`, `npm run dev` starts and stops it with the app, and `AGENT_PUBLIC_URL` in `.env` holds its address. Cloudflare takes files up to 100 MB; larger ones go in the media folder. To run the app without it, start `dev:api`, `dev:worker`, `dev:web` and `dev:agent` separately. On another computer, `npm run dev` skips the tunnel until that settings file exists.

## Notes

- AI features need an xAI key in `.env` as `XAI_API_KEY`: reading messy lyric sheets and directing a custom film. Without it, built-in rules clean the lyrics and everything else works.
- Each Grok call is recorded in the credit ledger. Users start with `DEFAULT_MONTHLY_CREDITS` (500). One credit equals `$0.01` of Grok spend, rounded up.
- Lyric timing uses forced alignment with Meta's MMS model (`apps/worker/aligner`). **Its weights are licensed CC-BY-NC 4.0, for non-commercial use only.** The stem splitter's weights are also for personal and research use only. Both must be replaced before charging for this app: see [the commercial deployment notes](docs/commercial-deployment.md).
- Transcription uses Whisper large-v3.
- Project settings, lyrics, versions, and film code live in Postgres. Songs, stems, pictures, clips, and exports stay on disk under `data/users/.../projects/...`.
- The preview and the export draw with the same code in `packages/karaoke-runtime`, so they match.
