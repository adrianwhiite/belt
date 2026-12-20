# Belt: project instructions

Belt is an AI karaoke web app, live at https://letsbelt.com (GitHub Pages from `main` of adrianwhiite/belt, which is public). Adrian is a product manager; Claude works as co-founder, designer and engineer.

## Design bar (applies to every change)

Belt's design bar is world-class consumer apps (Spotify Wrapped, Duolingo, Apple Music). Simple means easy to understand, not plain. Every screen should feel crafted: rich stage lighting that builds toward payoff moments (dim while browsing, brighter before performing, fullest on results, level-ups, and share cards), Belt's five colors, glow, depth, motion, and a celebrating Belter. Keep it all ages and uncluttered, but never flat or placeholder-looking. When in doubt, show me a render before shipping.

Belt's five colors (Playful Studio): #ff6b8b (coral, `--pink`), #2ee59d (electric mint, `--mint`), #ffb84d (gold), #9b8aff (violet), #4cc9f0 (blue). Stage indigo `--ink` #131124 (also `--bg`), surfaces `--surface-1` #1D1A33 and `--surface-2` #262242, paper #fbf9ff.

- Mobile first. Before shipping any visual change, send both a phone render and a desktop render, made with the real starter songs (not the test songs).
- Keep the current look. Nothing jarring, and no banners or pop-ups.
- Don't change other screens unless asked.

## Design system (what the code already does; match it)

- **Tokens** live in `:root` in `css/app.css` and `css/tokens.css` (Playful Studio, app-wide; inside a `.ps` element, the Pitch Lock drill, `--ink` flips to white text): `--ink`, `--ink-2` (raised surfaces on ink), `--paper`, `--muted`, `--pink`, `--mint`, `--gold`, `--violet`, `--sky`, and `--song` (the current song's colour). Use the variables, not new hex values. The five colours always appear together as a set, in that order: pink, green, gold, violet, blue.
- **Type**: two fonts. `--display` (Bricolage Grotesque, 700 to 800) for headlines, numbers and buttons; `--sans` (Plus Jakarta Sans, 500 to 800) for the UI and body text. No serif, cursive or monospace in anything a singer sees. Headlines are set tight (letter-spacing about -.04em, line-height about 1). Text sizes stay between 13 and 22px, apart from display moments (the wordmark, the score).
- **Shape**: buttons and pills are fully round (`99px`), icons and avatars are circles, cards use radii of 14–26px, and bottom sheets are `30px 30px 0 0`. Use what exists before inventing a new radius.
- **Layout**: one centred column (max 520px) on phones. Each screen has one main action, with the controls in the bottom third. Screens scroll rather than squash. The desktop layout is the same content laid out wider, not a different design.
- **Surfaces**: screens are dark ink with stage lighting (radial spotlights, a fine paper grain on home and the picker). Sheets, toasts and Belter avatars sit on light paper. Glass cards on ink use a faint paper tint, a hairline border and depth.
- **Shell**: a top bar (`belt.` wordmark with a coral dot on Home, the tab's name elsewhere; streak pill, Belter profile button, settings gear) and four tabs, Home, Songs, Coach, Party (`js/shell.js`). The tabs sit along the bottom under 900px and move into the top bar from 900px. They hide while singing, on results and during drills. Home leads with the hero card and one `Start singing` button; Songs pins a banner with `Sing this song` over a list that scrolls (starter posters are drawn in `js/posters.js`); Coach has Up next, From your last song and the 6-drill path.
- **Buttons**: `.btn-primary` (white, tactile lip) and `.btn-ghost` for the new screens; `.pill-warm` for small actions.
- **Components to reuse**: `.btn` (paper, `.ink`, `.ghost`, `.ghost-ink`), `.pill`, `.icon`, `.sheet` (slides up, with a springy ease), `.toast` (small and centred at the bottom, never a banner), `<details>` sections on results ("Your take", "Your stats"), `.coach-btn` for secondary actions inside those sections, `.badge` and `.mini` for Belters.
- **Motion**: one deliberate moment per screen, answering what the person did or building toward a payoff. Presses scale to .97. Every looping animation gets a `prefers-reduced-motion` off switch. Keep `:focus-visible` outlines.
- **Words**: plain and warm, in sentence case, written for all ages. Describe what happens, not how it works ("Your voice", not "vocal track"). No note names or music jargon shown to singers. Buttons say exactly what they do, and an action keeps the same name through its flow. Errors and empty states say what to do next.

## Frontend code conventions

- No framework and no build step except `tsc` for `src/coach`. Modules import from each other by relative path; the import map in `index.html` stamps every `js/*.js` and `js/coach/*.js`. Workers and worklets don't see the import map, so pass them resolved URLs (see `js/capture.js`).
- Style: compact vanilla JS in the existing file's style, with short comments that say why in plain words. New features go in their own module when they stand alone (`js/lab.js`, `js/capture.js`); one-screen tweaks stay where that screen lives.
- Settings live in localStorage under `belt.*` (use `pref()` and `setPref()` in `js/util.js`; `reduceMotion` is there too). Personal data stays on the device unless the person signs in.
- Analytics: only `track(name, props)` in `js/track.js`. Event names must be on its allowlist, props stay small and never personal, and nothing is sent from localhost.
- Each feature gets a Playwright test in `tests/test_<name>.py`, added to `TESTS` in `tests/run.py`, with `Check.ok(cond, 'plain sentence of what a person would notice')` and screenshots through `shot()`. Tests use `fresh()` and a fake mic, and never touch real YouTube or Google.

## Backend conventions (Supabase project `wksewqwujfrqmqliltbn`)

- Tables (`public`): `takes`, `favorites`, `performances`, `board_profiles`, `events`, `starter_songs`, `starter_plays`, `weekly_challenges`. Views: `funnel`, `funnel_summary`, `time_to_first_song`, `save_card`, `starter_shelf_stats`. Functions: `weekly_board`, `current_challenge` (security definer), `rls_auto_enable`. Storage holds recordings per user.
- Every table has RLS on. Per-user rows use the policies "Read own / Add own / Delete own", written as `(select auth.uid()) = user_id`. Anything public goes through a security definer function that returns only the columns it needs, never a whole table.
- Schema changes are named migrations (Supabase `apply_migration`, snake_case names such as `speaker_takes_off_board`). Run `get_advisors` (security) after each one. `supabase/setup.sql` holds the original setup only, so check `list_migrations` for the current state.
- The Edge Function `belt-ai` holds the third-party AI keys (Gemini, Replicate: Demucs and WhisperX); only signed-in users can call it. New AI calls go through it, never from the app with a key.
- The app talks to Supabase only with the publishable key (`js/account.js`). Nothing personal is shown on the leaderboard beyond first name and last initial.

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

Milestone 1 is done and on `main`, and SwiftF0 is live: every take is measured by SwiftF0 and records `tracker: 'swiftf0'` (YIN only if it fails to load).

- `src/coach/*.ts` (built to `js/coach/`): every threshold in `config.ts`; `extract.ts` turns pitch frames into Findings JSON (schema-checked in `index.ts`); `stream.ts` holds the resampler and the SwiftF0 streaming rule; `yin.ts` is the fallback tracker with the same interface.
- SwiftF0: `vendor/swift-f0/model.onnx` (MIT, lars76/swift-f0) on onnxruntime-web 1.31.1, WASM backend only, one thread (`vendor/onnxruntime-web/`: `ort.wasm.min.mjs`, its loader `ort-wasm-simd-threaded.mjs`, and `ort-wasm-simd-threaded.wasm`, 14.8 MB raw, about 3.8 MB gzipped; the README there has the hashes). `js/capture.js` points the worker there with `ORT`. Load is about 0.6–0.75 s and warm-up about 0.1 s in desktop Chromium, about 0.25 s plus 0.03 s in Node; the worker reports both (`captureLoadMs()`). Not yet measured on a real phone.
- `js/capture-worklet.js` → `js/pitch-worker.js`, driven by `js/capture.js`: an AudioWorklet tap beside the existing mic chain (the live dot is unchanged). It passes audio by message on letsbelt.com and by SharedArrayBuffer only when the page is cross-origin isolated (GitHub Pages can't send COOP/COEP, and COEP would break the YouTube player). Frames every 16 ms at 16 kHz.
- Scores after a song now come from the worker's frames, put on the old detector's grid with `onGrid`; `detectPitch` is the fallback. On a speaker, wherever Belt took the music out, the worker re-runs on the cleaned take. Findings are stored on `Y.take.findings` (YouTube) and `S.last.findings` (Belt and own songs), but aren't shown in the UI yet.
- `eval/`: deterministic fixtures (`node eval/make-fixtures.mjs`), sung with harmonics like a voice (SwiftF0 is trained on voices and misreads bare sines), and 28 unit tests: every measuring test runs on both YIN and SwiftF0 (the same vendored build, in Node) at the 5-cent bar. `tests/test_coach.py` covers the worker end to end, on both audio paths, and real takes (a Belt song with Hear yourself on, one on a speaker, and a YouTube video) recording `swiftf0` with no WASM or MIME errors.
- Speaker A/B test: letsbelt.com/?mic → Speaker test. Speaker takes alternate A (echo, noise and level on) and B (all off); Your stats gets "Export take data" (JSON, no audio: setting, device, frames summary, findings, old vs new scores). Code in `js/lab.js`. Decision: keep the current settings until these real phone recordings decide.

Milestone 2 (bleed gating, abstains and threshold tuning) is on `main` (PR #1).

- The ship gate: `node eval/scorecard.mjs` runs SwiftF0 and the extractor over 328 synthetic takes in the spec's 9 classes (`eval/suite.mjs`, built in memory from a fixed seed). It judges each finding against the notes' true labels (`eval/judge.mjs`), prints every section 6 gate, and exits 1 on a failure. `--verbose` lists the misses and `--set=a.b=x` tries a threshold. Labelled real takes go in `eval/real/` (gitignored, manifest format in `eval/README.md`) and are scored on their own rows.
- Scorecard now, all passing: precision 100% (249/249, every class 100%), false flat/sharp on good takes 0/60, recall 91.4% (212/232), note-centre MAE 2.3 cents (276 notes), octave errors 0.1% of frames used, abstain on unusable audio 39/39. LLM faithfulness waits for Milestone 3. These are synthetic: real phone takes will score lower, and they decide the next round of tuning.
- What changed: an octave check on every voiced frame (`stream.ts`: corrects readings an octave or two high, marks octave-low readings unsure), octave slips dropped inside notes, vibrato praised only on a 1.5 s note or three of them, no flat/sharp past 45 cents (which note was meant is a guess), praise only within 20 cents, and scoops from above as well as below. Each number in `config.ts` says why, and each was checked by turning it off on the suite.
- Weak spots: voices louder every other cycle (vocal fry) abstain rather than get coached (octave class recall 60%). A speaker at 5 dB gets no required findings. 139 trusted frames out of 67,000 came from the speaker, not the singer.

Milestone 3 (the coach's words) is on `main` (PR #3).

- `src/coach/coach.ts` (no imports, so the same file runs in the browser, the Edge Function and the tests; `tools/stamp.py` copies it to `supabase/functions/belt-ai/coach.ts`, and `--check` verifies the copy): `coachState` (a take is `coach`, `clean` when no fix has confidence of 0.85 or more, or `abstain` when capture quality is poor), `validateCoach` (the Section 5 contract: exactly `{headline, win, fix, drill_intro}`, every sentence on a real `finding_id`, numbers, times and notes only from that finding with cents to the nearest 5, banned terms and health claims, at most 2 short sentences, no dashes or semicolons, and the house rule of no note names or music jargon), `fallbackCoach` (plain template words straight from the findings), `coachFrom` (ask, validate, retry once saying what was wrong, then the template) and `cleanFindings` (what the server accepts). Only `coach` takes reach the model; clean and abstain takes are answered by the template.
- `belt-ai` has a `coach` action: Findings JSON only, never audio, to a Haiku 4.5 class model (`COACH_MODEL` overrides `claude-haiku-4-5`), validated server-side. It needs the secret `ANTHROPIC_API_KEY`; without it, or on any failure, it answers 200 with the template. Signed-out users and local dev never call it: `js/coachcard.js` shows the template at once, and signed in it shows a soft placeholder for up to 7 s, checks the server's words again, and falls back to the template on any miss.
- The coach card (`#resCoach` on Belt and own-song results, `#ytCoach` on YouTube results; hidden on quiet takes and saved takes): a headline, one win (green), one fix (gold), or the clean-take note with "Pick a harder song" (opens New song), or a "couldn't hear you" note with what to try. `drill_intro` is the line above the Fix this button (Milestone 4); when it's empty (the template's) the card says `DRILL_INTRO` from `drill.ts`.
- Tests: `eval/test/validator.test.mjs` (24 tests, 52 in all), the scorecard's "Coach words pass the validator" gate (656/656), and `tests/test_coachcard.py` (phone and desktop, all three states, signed-in and failure paths, both results screens). Live model answers aren't in the scorecard: each one is validated before anyone sees it.

Milestone 4 (Fix this) is built on the branch `claude/issue-4-20261218-1407`, waiting for review before it goes to `main`.

- `src/coach/drill.ts` (no imports, pure): `stepDrill` (one pitch frame in; low, locked or high; a rep is `hold_s` in a row within `tolerance_cents`, a 0.3 s blip is forgiven, longer starts the hold over; pitch is taken in the nearest octave so any voice can match the tone), `tickDrill` (the 30 s cap, then `timeout`), `retryDelta` (the same note near where it was, at least 0.3 s: `locked` inside the tolerance, `closer` if 10+ cents nearer the middle, else `again`, or `unheard`), and every word shown (`drillWords`, `retryWords`; no note names, cents or dashes).
- `js/drill.js`: the full-screen Pitch Lock overlay (`#drill` in `index.html`, styles at the end of `css/app.css`). A Web Audio tone (a soft wave with a gentle start and end), then live frames from SwiftF0 (the worker's new `live` mode: `captureStart(rate, true)` and `captureLive(fn)`, about 0.35 s behind the voice) drive the ring, the orb (low sits under the middle, high above) and three dots. Frames before the tone ends plus 0.3 s are ignored so the tone doesn't count as singing. "Retry that part" counts in (the mic starts listening at "2" so the quiet is there to measure), plays the song from `retry_seek_s` (`beltSource`: the backing track from `S.tracks`; `ytSource`: `seekTo` and `playVideo`, with the video's clock read the way the stage does), measures with `analyzeTake` on the same frames and shows the delta (`You nailed it`, `Getting closer`, `Run it back`, or `Couldn’t hear that part` when the take is too noisy to say). Nothing is saved, scored or counted. Close, Escape, another screen or the page going to the background lets go of the tone, the song, the mic and the clocks.
- The coach card shows the `drill_intro` line and **Fix this** only when the take has a `drill` and it's about the very fix the card shows (`bestFix` is the drill's finding). `js/results.js` `fixThis` and `js/youtube.js` `fixThisYT` open it; YouTube's recorded-take replay is held off while it runs (`Y.drilling`).
- Tests: `eval/test/drill.test.mjs` (the state machine, the retry delta, the words), `tests/test_drill.py` (phone and desktop on Belt results, phone on YouTube results, with a synthetic voice that is silent except while the drill wants singing; `belt.drillMax` shortens the 30 s cap for tests).
- Not yet measured on a real phone: the live latency, the tone's loudness against a speaker, and whether the retry's bleed gate says `unheard` too often on a speaker (it says so rather than guess).

Next: deploy the `coach` action (see the PR), check SwiftF0's load time and the octave check's cost on a real phone, record labelled phone takes into `eval/real/` and re-run the scorecard, read the A/B exports to settle the speaker mic setting, then try Fix this on a real phone (live latency, the retry on a speaker).
