# Before charging for BSharp Karaoke

Notes from 22 December 2026, to revisit when we deploy for monetization. Prices and licences change, so check them again. This is not legal advice.

## Must replace first

| Used today | Job | Problem |
|---|---|---|
| Meta MMS (`MMS_FA`), in `apps/worker/aligner/align.py` | Lyric sync | Weights are [CC-BY-NC 4.0](https://docs.pytorch.org/audio/2.11.0/generated/torchaudio.pipelines.MMS_FA.html), non-commercial. Hosting it ourselves does not change that. |
| Demucs weights (`htdemucs.onnx`), in the `demucs` npm package | Stem splitting | The package's `LICENSE.md` says the weights are for "personal and research use only". The code is MIT. |

Whisper large-v3 (transcription) can probably stay. We believe it is MIT-licensed, but have not checked the exact weights we download.

## Lyric sync options

No published test was found comparing any of these with MMS on singing.

| Option | Commercial use | Vietnamese | Notes |
|---|---|---|---|
| [NVIDIA Parakeet CTC Vietnamese](https://build.nvidia.com/nvidia/parakeet-ctc-0_6b-vi/modelcard) | Yes per its model card, under NVIDIA's own licence | Yes | Trained for speech. Same kind of model (CTC) as MMS, so most alignment code should carry over. Read the licence text: NVIDIA's pages name it differently. |
| [Qwen3-ForcedAligner-0.6B](https://huggingface.co/Qwen/Qwen3-ForcedAligner-0.6B-hf) | Yes, [Apache 2.0](https://arxiv.org/html/2601.21337) | Not listed | Chinese, Cantonese, English, French, German, Italian, Japanese, Korean, Portuguese, Russian, Spanish. |
| [AudioShake](https://developer.audioshake.ai/) (paid API) | Yes, sold to businesses | Not confirmed | Made for lyrics; karaoke is a stated use. [Listed at $0.10/min](https://aws.amazon.com/marketplace/pp/prodview-ftko37es5f4vw). |
| [ElevenLabs](https://elevenlabs.io/docs/overview/capabilities/forced-alignment) (paid API) | Check the plan | Not confirmed | Nothing found about singing. [About $0.22/hour](https://fal.ai/models/fal-ai/elevenlabs/forced-alignment/llms.txt) through a reseller. |

Avoid [nguyenvulebinh/lyric-alignment](https://huggingface.co/nguyenvulebinh/lyric-alignment): also CC-BY-NC 4.0.

## Stem splitting options

- Launch with users uploading their own stems. No model needed.
- [AudioShake](https://aws.amazon.com/marketplace/pp/prodview-ftko37es5f4vw): listed at $2/min, about $8 for a 4-minute song.
- [LALAL.AI](https://www.lalal.ai/pricing/): looks much cheaper. Confirm its terms allow use inside a paid product.

## Current leaning (not decided)

1. Lyric sync: Parakeet for Vietnamese, Qwen for the languages it covers, on our own server.
2. Stem splitting: users upload stems at launch, paid API later.
3. Transcription: keep Whisper.

## Where things run

Models run on our server, never on customers' computers. Paid APIs run on the provider's side, and customers' audio goes to them, so the privacy policy must say so.

- Own server: no per-song fee, but it costs money while idle. A server without a GPU may be enough; measure first.
- Paid API: little setup, pay per song. Suits low usage at launch.
- MP4 export is processor-heavy and may cost more than lyric sync once several customers export at once.

## Song rights

- A US appeals court held that showing lyrics in time with music [needs a sync licence](https://studicata.com/case-briefs/case/leadsinger-inc-v-bmg-music-publishing). [Another court disagreed](https://www.hollywoodreporter.com/business/business-news/courts-sing-tunes-karaoke-copyright-62248/).
- Users upload the songs, so ask a music lawyer about terms of service, a takedown process and which licences we need. Have them check the model licences too.

## To do when we pick this up

- [ ] Re-check licences and prices above
- [ ] Test Parakeet and Qwen against MMS on a real Vietnamese vocal and a song with known word times. MMS baseline on our synthetic English test: median 0.03 s off, worst 0.17 s
- [ ] Replace MMS and remove its weights from the deployment
- [ ] Replace or switch off Demucs splitting
- [ ] Confirm the licence of the exact Whisper weights
- [ ] Measure server cost for sync, transcription and export
- [ ] Talk to a music lawyer
