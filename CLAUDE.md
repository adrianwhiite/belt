# Belt: project instructions

Belt is an AI karaoke web app, live at https://letsbelt.com (GitHub Pages from `main` of adrianwhiite/belt, which is public). Adrian is a product designer; Claude works as co-founder, designer and engineer.

## Design bar (applies to every change)

Belt's design bar is world-class consumer apps (Spotify Wrapped, Duolingo, Apple Music). Simple means easy to understand, not plain. Every screen should feel crafted: rich stage lighting that builds toward payoff moments (dim while browsing, brighter before performing, fullest on results, level-ups, and share cards), Belt's five colors, glow, depth, motion, and a celebrating Belter. Keep it all ages and uncluttered, but never flat or placeholder-looking. When in doubt, show me a render before shipping.

Belt's five colors: #ff5d8f (pink), #3ddc97 (green), #ffb020 (gold), #9b8aff (violet), #4cc9f0 (blue). Ink #1d1631, paper #fbf9ff.

- Mobile first. Before shipping any visual change, send both a phone render and a desktop render, made with the real starter songs (not the test songs).
- Keep the current look. Nothing jarring, and no banners or pop-ups.
- Don't change other screens unless asked.

## Working conventions

- After editing any file in `css/` or `js/`, run `python3 tools/stamp.py` (content-hash stamps in the import map; it also builds `src/coach` → `js/coach` with `tsc`). `python3 tools/stamp.py --check` verifies everything is current.
- Tests: `python3 tests/run.py` (Playwright, about 10 minutes; `python3 tests/run.py coach` runs one). Screenshots land in `tests/out/`; look at them before shipping visual changes. Coach unit tests: `node --test eval/test/*.test.mjs` (Node 22 needs the file list, not the folder).
- Ship in small, testable steps; commit and push to `main` (GitHub Pages deploys from it) after each change Adrian approves, and say what to check after each step. Bigger work goes on a branch until it passes.
- Commit messages end with the co-author and session lines given in the session's system reminder.
- `node --check` on a module can pass while the browser rejects it; check modules with `node --input-type=module --check < file.js`.

## Privacy and security

- The repo is public: no secrets, private business notes, personal emails or copyrighted audio. Only the Supabase publishable key and project id (`wksewqwujfrqmqliltbn`) may appear in code.
- Never paste or ask for secret keys in chat (Google client secret, Supabase secret and service_role keys, Resend API key). The Replicate token lives only in Supabase secrets.
- Leaderboard guardrails: RLS on `board_profiles`; `weekly_board` returns only Belter, first name and last initial, score and rank; hidden users are left out but still see their own rank; the week resets in UTC.
- No raw audio leaves the phone for coaching work; exports are JSON only.

## How the app fits together

- Vanilla ES modules in `js/`, an import map in `index.html` stamped by `tools/stamp.py`. Shared state is `S` (`js/state.js`); `window.belt` is the debug handle tests use.
- Desktop layout applies at `(min-width:1100px) and (min-height:620px) and (orientation:landscape)`, with JS zoom from 1440×900.
- Mic: `js/audio.js` `getMic(aec, full)` feeds the live pitch dot (analyser), the monitor and a ScriptProcessor recorder. Headphones: echo, noise and level all off. YouTube on a speaker: all on (`micFor` in `js/listen.js`). Belt and own-file songs: echo cancelling only, on a speaker.
- After a song: YouTube in `js/youtube.js` (`voiceOnVideo`, `speakerClean` in `js/echo.js`, `highlights`, `singAlong`); Belt and own-file songs in `js/stage.js` `finish` (`cancelMusic` on a speaker, then `scoreTake`).
- Supabase: `supabase/setup.sql` and the `belt-ai` Edge Function.

## Vocal coach: where it stands

Spec: `docs/vocal-coach-spec.md`. Findings format: `docs/findings.schema.json`.

Milestone 1 is merged to `main`, with one piece left:

- `src/coach/*.ts` (built to `js/coach/`): every threshold in `config.ts`; `extract.ts` turns pitch frames into Findings JSON (schema-checked in `index.ts`); `stream.ts` holds the resampler and the SwiftF0 streaming rule; `yin.ts` is a stand-in tracker with the same interface.
- `js/capture-worklet.js` → `js/pitch-worker.js`, driven by `js/capture.js`: an AudioWorklet tap beside the existing mic chain (the live dot is unchanged). It passes audio by message on letsbelt.com and by SharedArrayBuffer only when the page is cross-origin isolated (GitHub Pages can't send COOP/COEP, and COEP would break the YouTube player). Frames every 16 ms at 16 kHz.
- Scores after a song now come from the worker's frames, put on the old detector's grid with `onGrid`; `detectPitch` is the fallback. On a speaker, wherever Belt took the music out, the worker re-runs on the cleaned take. Findings are stored on `Y.take.findings` (YouTube) and `S.last.findings` (Belt and own songs), but aren't shown in the UI yet.
- `eval/`: deterministic fixtures (`node eval/make-fixtures.mjs`) and 10 unit tests, all passing on YIN. `tests/test_coach.py` covers the worker end to end, on both paths.
- Speaker A/B test: letsbelt.com/?mic → Speaker test. Speaker takes alternate A (echo, noise and level on) and B (all off); Your stats gets "Export take data" (JSON, no audio: setting, device, frames summary, findings, old vs new scores). Code in `js/lab.js`. Decision: keep the current settings until these real phone recordings decide.

**Still to do: SwiftF0.** `vendor/swift-f0/model.onnx` (MIT, lars76/swift-f0) is in the repo, but onnxruntime-web isn't, so the worker falls back to YIN and every take records `tracker: 'yin'`. To finish:

1. Vendor only the minimal onnxruntime-web browser WASM files: `ort.wasm.min.mjs` and `ort-wasm-simd-threaded.wasm`, in `vendor/onnxruntime-web/`. Not the full package.
2. Set `const ORT = { js: '/vendor/onnxruntime-web/ort.wasm.min.mjs', dir: '/vendor/onnxruntime-web/' }` in `js/capture.js` (it's `null` now). The worker already runs one thread and handles the model's inputs (`audio` [1,N], scalar `fmin`/`fmax`) and warm-up.
3. Check that takes record `tracker: 'swiftf0'`. Run the eval fixtures through SwiftF0: in `eval/harness.mjs`, pass an ORT-backed `infer` (`onnxruntime-node` or the web build), and keep the 5-cent bar. Note the model's load and warm-up time. Then run the full suite and push.

In Claude's cloud sessions so far, the npm registry and the CDNs have been blocked even with package access turned on; GitHub clone works. If npm is blocked, ask Adrian to attach the two files instead.

Next, after SwiftF0: read the A/B exports to settle the speaker mic setting, then build Milestone 2 from the spec.
