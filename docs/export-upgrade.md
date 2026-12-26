# Export upgrade: lossless sound and 4K

The owner asked for this on 2026-12-25: the best audio quality possible, 4K video, and everything done by the Export button, with no script to run.

**Built on 2026-12-25.** The notes below are the plan as it was before the work, so "today" means before it, and line numbers have moved. What was done differently:

- 4K scaling is in one file, `packages/karaoke-runtime/hi-res.js`, that the worker loads only for 4K. The drawing code itself did not change, so 1080p and the preview draw as before.
- Best quality is offered for MP3 and other compressed tracks too. The sound is not compressed again, and the app never calls it lossless.
- **Faster export** (`fast` in the job) draws up to five 4K frames at once, or three at 1080p, and the encoder still gets them in order. It is off by default until the owner's Mac mini arrives. On an M3 Pro, a 4:50 song in the Northern lights look took 5.9 minutes instead of about 21.6. Five pages drawing on the processor beat three on the graphics chip. Films coded by the AI always go one frame at a time.
- The colour fix is in, for every format.
- A split backing track is saved as a 24-bit WAV, turned down only if it would clip.

## What the owner should get

In the Export window, a choice for each export:

| Choice | Picture | Sound | File |
| --- | --- | --- | --- |
| **Best quality** (for YouTube) | 3840 × 2160 | The original audio, uncompressed | `.mov` |
| **4K MP4** | 3840 × 2160 | AAC 384 kbps | `.mp4` |
| **1080p MP4** | 1920 × 1080 | AAC 384 kbps | `.mp4` |

It must work the same for the original song, for versions in other keys, and for bots. YouTube compresses the sound again, so the master gives it the cleanest starting point. YouTube also generally gives 4K uploads a higher-quality stream.

## How it works today

`runExport` in `apps/worker/src/pipeline.ts:354` draws each frame in a headless browser and sends JPEGs to ffmpeg, which reads `doc.audio` itself. The picture is 1920 × 1080 and the sound is always AAC at 256 kbps, even when the backing track is a WAV.

## Step 1: lossless sound (small change)

ffmpeg already receives the original file, so only the output settings change. Write a `.mov` and choose the sound by the source's codec, from `ffprobe`:

| Backing track | Sound settings for the `.mov` |
| --- | --- |
| WAV (`pcm_*`) | `-c:a copy` |
| 24-bit FLAC | `-c:a pcm_s24le` |
| 16-bit FLAC | `-c:a pcm_s16le` |
| MP3, M4A, OGG | Already compressed. Do not call it lossless. Say so in the window and offer the MP4 |

For the MP4 files, raise `-b:a 256k` to `384k`.

**Prove it before marking the job done.** Compare the sound in the WAV and in the finished file; the two lines must be the same. Use the source's own codec (`pcm_s16le`, `pcm_s24le`):

```bash
ffmpeg -v error -i song.wav -map 0:a:0 -c:a pcm_s24le -f md5 -
ffmpeg -v error -i master.mov -map 0:a:0 -c:a pcm_s24le -f md5 -
```

If `-t` cuts the end of the song, the two will differ, so compare the same length of both.

Tested with ffmpeg on this Mac, on 12 seconds of a real 24-bit master and a 4K test pattern sent as JPEGs, as the app does: `-c:a copy` into `.mov` was identical to the WAV, 24-bit FLAC decoded to identical samples, 384 kbps AAC worked, and the sound was exactly in sync in every file.

## Step 2: stop losing quality when a mixed song is split

In `runSeparate`, `pipeline.ts:85`:

- **Bug: the backing track comes out about 9.6 dB too quiet.** `amix` divides the volume by the number of inputs. Add `:normalize=0` to the filter. Tested: -19.5 dB became -29.1 dB as it is now, and stayed at -19.5 dB with the fix. Check that the fixed mix does not clip on a loud song.
- **The backing track is saved as an MP3** (`-q:a 2`), so an export of a split song can never be lossless. `instrumental.wav` is already made in the same folder. Use that as `latest.audio`. An MP3 can stay for quick preview.
- The source is also converted to 44.1 kHz before splitting. Splitting always changes the sound, so for the best result the owner should upload a real backing track.

Songs that are already split keep their quiet MP3 until they are split again. Do not change them without asking.

## Step 3: real 4K

Setting the project to 3840 × 2160 is not enough: the drawing code has many sizes written for 1920 × 1080. Keep drawing in 1920 × 1080 units and put a scale of 2 underneath.

In `packages/karaoke-runtime`, with `S` = 1 for the studio and 2 for a 4K export:

1. **Main canvas** (`film-runtime.js:1743`): make it `W * S` by `H * S`, then `ctx.setTransform(S, 0, 0, S, 0, 0)`. Setting a canvas's size clears the scale, so set it afterwards. Any code that resets the transform must put `S` back.
2. **`shotLayer`** (`:369`): the same size and scale.
3. **Copies from one canvas to another** use real pixels for the source and scaled units for the target. Multiply the source numbers by `S` in the dissolve (`:482`) and the VHS band (`:965`). Give the two VHS copies at `:958` a size: `drawImage(canvas, slip, 0, W, H)`.
4. **Glow**: `shadowBlur` and `shadowOffset` ignore the scale, so at 4K every glow would be half as big. Multiply them by `S`. They are in `film-runtime.js`, `sing-along.js` and `equalizer.js`; search for `shadow` to find them all.
5. **Pictures**: set `imageSmoothingQuality = 'high'` at 4K, so enlarged pictures stay clean.
6. **Video backgrounds**: `prepareClips` (`pipeline.ts:311`) shrinks clips to 1920 wide. For 4K allow 3840 and a higher bitrate, and use a different file name, because the 1080p copy is kept and would be used again.

With `S` = 1 the picture must be exactly what it is today.

Lyrics and graphics become truly sharper. Pictures and clips are only as sharp as the uploaded file. `openFilm` can pass the scale to the page the same way it passes `CLIP_PROXIES`.

A 4K frame has four times the pixels, so exports will take longer. Time ten seconds of a real song before showing the owner an estimate.

## Step 4: the rest of the app

- **API** (`apps/api/src/index.ts:425`): accept and check the choice, and save it in the job's `params`. An export that is already waiting is shared instead of started twice; that check must also compare the choice.
- **File names**: `.mp4` is written into `pipeline.ts:359`, `ExportDialog.tsx:24` and `apps/api/src/agent-routes.ts:76`. Use the finished file's own ending. `.mov` already has its type in `mimeFor`.
- **Export window** (`apps/web/src/studio/ExportDialog.tsx`): the choice, the sentence that says "MP4, 1920 × 1080", and the size and sound of each finished video.
- **Bots** (`apps/agent/src/tools.ts:367`): the same choice in `export_video`. `get_download_link` takes the newest export, so it needs to say which kind it found. Update `media/BOT-GUIDE.md` too.
- **Large files**: at 31 Mbps, as in the test, a five-minute 4K song is about 1.2 GB. Check downloads through the Cloudflare tunnel, and free disk space before starting.
- **README**: update step 6, "Export", once it is built.

## Optional: colour

In the test above, the finished video was marked `yuvj420p`, full range, BT.601, because the frames are JPEGs. YouTube expects BT.709, limited range. Compare an uploaded video with the studio. If the colours differ, convert them in ffmpeg with the `scale` filter and mark the file as BT.709.

## Do not copy these from the Motion Generator project

That project exports inside the browser and has different problems. This app does not need its 320 kbps limit, its 44 ms sound correction, or its code for streaming the video to disk. ffmpeg already takes care of all three.

## Done when

- [ ] A song with a WAV backing track exports to a `.mov` whose sound matches the WAV exactly.
- [ ] The same is true for a version in another key.
- [ ] A song with an MP3 backing track is never called lossless.
- [ ] At 1080p, frames before and after the change are identical.
- [ ] At 4K, every look, lyric animation and equalizer has the same layout and glow as at 1080p. Check Vietnamese accents, a dissolve and the VHS look.
- [ ] A full-length song exports at 4K, and cancelling halfway leaves no partial file.
- [ ] The type check passes for `web`, `api`, `worker` and `agent`.
