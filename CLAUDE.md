# BSharp Karaoke Studio

A local web app that turns audio stems, lyrics, and pictures or videos into karaoke videos. Users work in a studio with a live preview above a timeline. Outside bots do the same job through an MCP server. Many of the songs are Vietnamese, so check text changes with accented letters.

`README.md` covers setup, features and how to run it. `media/BOT-GUIDE.md` is what the bots read.

## Parts

npm workspaces, TypeScript run with `tsx`, no build step in development.

| Folder | What it is |
| --- | --- |
| `apps/web` | The studio: React, Vite, port 5174. Panels and timeline in `src/studio` |
| `apps/api` | Fastify, port 4000, Postgres through drizzle |
| `apps/worker` | Runs one job at a time: stems, lyric timing, AI film, export |
| `apps/agent` | MCP server for bots, `127.0.0.1:4100` |
| `packages/shared` | Types, lists of looks and styles, scene helpers. Imported straight from `src` |
| `packages/karaoke-runtime` | Plain JavaScript that draws every frame on a canvas |

- A song is one JSON document, `ProjectDoc`, in `projects.doc`. Each save raises its revision, and bot edits must name the revision they are based on.
- `apps/api/src/lib/doc-patch.ts` validates every edit. A new field needs the type and `editableKeys` in `packages/shared/src/index.ts`, and a rule there.
- The preview and the export use the same runtime, so a drawing change affects both. The runtime is copied into each song when it is compiled, so refresh the studio page to see a change. Finished exports do not change.
- Every frame is a function of the time `t`. No state between frames and no `Math.random()`, or the export will differ from the preview.
- A song without audio has duration 0 and is always drawn at 0:00.
- `sing-along.js` draws the two-row animations (bouncing ball, colour sweep) and the progress bar. `film-runtime.js` draws the looks, title, watermark and the other animations.

Two things are called versions: `song-versions.ts` is the same song in other keys, `versions.ts` is the history of AI-made films.

## Rules the owner has decided

**Lyrics**
- Sung lines never slide or scroll. Each stays in its row while it is sung, then the row takes the next words.
- Every animation has the colour sweep, the white bevel and the trail options.
- Upcoming lines show ahead of the voice. Breaks of 7 seconds or more show the progress bar, shorter pauses a lead-in bar.
- All lines of a song are the same size. A line that is too long goes over two rows instead of shrinking.

**Title and backgrounds**
- Every song shows a title card unless the owner hides it. It lies over the backgrounds at `titleTime`, on its own timeline track, and is not a scene.
- Scenes always cover the whole song. A stretch without a picture is a scene with an empty `plate`.
- Pulling a picture's end in leaves an empty stretch. Pulling it out covers the neighbour. Moving it keeps every length.
- Crops belong to the scene, and the uploaded file is never changed.
- The Plain and Blank looks add nothing over the background, not even shading behind the words.

**Versions in other keys**
- A version has only its own subtitle and audio. Everything else comes from the original.
- The app does not change the pitch. The bot or the owner supplies the audio, the same length as the original.

**Style templates**
- An account has any number of named styles, each with its brand and logo (`apps/api/src/lib/style-templates.ts`). In the interface they are called "Style Template". The looks in `templates` are something else.
- One template can be used for new songs. Existing songs change only when the owner applies a template, and never when one is updated or deleted.
- Bots can list and apply them, but not create, change or delete them.

**Files**
- With `ASSETS_IN_MEDIA=true`, a song's files live in `Studio files` inside its folder under `MEDIA_DIR`, which is on an external drive here. They must stay out of git, and only `media/BOT-GUIDE.md` is tracked.
- Uploads go up to 1 GB (`apps/api/src/lib/media.ts`). Upload links through the Cloudflare tunnel stop at 100 MB.
- Uploaded videos are always silent. The sound is the backing track.

**Bots**
- They can export, but not delete songs, run the AI director or change the account.
- When a bot tool changes, update `media/BOT-GUIDE.md` too. The app copies it to `MEDIA_DIR` when it starts.

**Licences**: the lyric aligner and stem splitter are not licensed for commercial use. See `docs/commercial-deployment.md` before anything that charges money.

## Adding a look

1. An entry in `templates` in `packages/shared/src/index.ts`. The API and the bots pick it up from there.
2. A function with the same id in `looks` in `film-runtime.js`, and one in `plates` if it needs its own background when there is no picture.
3. A thumbnail in `lookArt` in `apps/web/src/studio/StylePanel.tsx`.
4. The number of looks in `README.md`.

## Working here

- The owner usually has `npm run dev` running, and it restarts on every save. Do not stop it, the tunnel or any other process you did not start.
- Songs in the database and on the drive are real work. Do not edit them to test something.
- Commit and push only when asked.
- Write interface text in short, plain sentences.

## Checking a change

There is no test suite.

```bash
npx tsc --noEmit -p apps/web
node --check packages/karaoke-runtime/film-runtime.js
```

Type-check each app you touched (`api`, `web`, `worker`, `agent`), and all four after a change in `packages/shared`.

Check behaviour in the browser with Playwright (`chromium.launch({ headless: true, channel: 'chrome' })`):

- Put the script in a temporary folder inside `apps/agent`, so it finds the packages, and remove it afterwards.
- Sign up a throwaway account at `/api/auth/sign-up/email` on port 5174, with an `Origin` header and an `@example.test` address.
- Give test songs an unmistakable title, because each one creates a folder on the drive.
- Clean up afterwards: the account's row in `"user"`, `data/users/<id>`, `<MEDIA_DIR>/.song-defaults/<id>` and the test songs' folders in `MEDIA_DIR`. Check each path before deleting it.
- To check drawing alone, load the runtime in a page and call `KaraokeFilm.boot(project)`, then `renderExact(t)`. This needs no account.
