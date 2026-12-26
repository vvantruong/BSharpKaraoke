# BSharp Karaoke as a desktop app

Notes from 24 December 2026, to revisit later. Nothing is built yet. Licences and versions change, so check them again. This is not legal advice.

## The idea

- A self-contained desktop app for other people as well as the owner.
- No Grok bots and no cloud services (owner's decision). Songs, models and exports stay on the user's computer.
- Everything else should match the current studio: looks, lyric animations, timeline, versions in other keys, preview and MP4 export.

## Is it possible?

Yes. The studio, the preview and the export already run locally. The work is packaging what they depend on and replacing two models.

**Left out**, because they call Grok or serve outside bots:

- The AI director, which codes a one-off film
- AI lyric clean-up (finds choruses, fixes spelling, writes out repeats). Pasted lyrics are still tidied by the app's own rules.
- Bot access, the MCP server (`apps/agent`), the Cloudflare tunnel and AI credits

**Still local:** transcription, lyric timing, stem splitting (once its model is replaced) and export.

## Proposed shape (not tested)

Electron, for Apple Silicon Macs first and Windows later.

| Today | Desktop app |
| --- | --- |
| Four programs from `npm run dev` | API and worker start and stop with the app |
| Postgres | An embedded database. The job queue uses `for update skip locked`, so check that it works or replace it |
| Sign-in | One local user |
| Playwright with Chromium or Chrome for export | Electron's own browser, if its frames match |
| `ffmpeg` and `whisper-cli` installed separately | Bundled |
| Python environment for `align.py` and `transcribe.py` | Bundled, or the models converted to run without Python |
| Fonts from Google Fonts, in the studio and in every song's page | Bundled, or text looks wrong offline. Check Vietnamese accents |
| Models downloaded into caches (timing 1.2 GB, Whisper large-v3 2.9 GB) | Downloaded once with progress and resume, or a larger installer that never needs the internet |

## Must settle before giving it to anyone

- **Lyric timing:** Meta MMS is non-commercial. Test Parakeet for Vietnamese and Qwen for the languages it covers.
- **Stem splitting:** the Demucs weights are for personal and research use. Launch with users adding their own stems, or find a model we may distribute. A paid API does not fit an offline app.
- **ffmpeg:** exports use `libx264`, which is GPL. Consider the Mac's own encoder (`h264_videotoolbox`) with an LGPL build, and ask about H.264 patents.
- **Model and font licences:** confirm each one allows us to distribute it.
- **Song rights:** see the lawyer questions in [commercial-deployment.md](commercial-deployment.md).

That note plans for models on our server. In a desktop app they run on the user's computer, so there is no server bill, but speed depends on their machine.

## Order of work

1. **Prototype** in a new `apps/desktop`, with its own test data: the studio in a window, an embedded database and one full export.
2. **Lyric timing test** on real sung Vietnamese. If no replacement is good enough, that affects the whole product, so do this before polishing.
3. **Self-contained build:** bundle everything, with model downloads that recover from failure.
4. **Release:** Apple developer account and signing, updates, and a test on a clean Mac with the network off.

## Still to decide

- Free, one-off price or subscription. An offline app has no server to check a subscription.
- Models downloaded on first use, or included in the installer
- Whether update checks are acceptable, since they use the internet
- One codebase with bots and AI switched off for desktop (suggested), or a separate product
- How to bring in existing songs. Copy them and leave the originals alone. Songs with an AI-made film need a decision.
