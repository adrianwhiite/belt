# Coach eval

Synthetic fixtures with a known answer, and unit tests for Belt's pitch frames and findings (`js/coach`, built from `src/coach`).

- `node eval/make-fixtures.mjs` writes `eval/fixtures/*.wav` (16 kHz mono) and `manifest.json` (what each should produce). Deterministic.
- `node --test eval/test/*.test.mjs` runs them through the same code the app runs: resampler, streaming frames, feature extractor, schema check.

Fixtures: voice-like held notes (harmonics falling off at 1/h, like a sung vowel; 3.5 s, past the 3 s the coach needs) at A3, E4 and C5, notes 15/30/35 cents off, four 150 ms upward scoops and four clean onsets, 5.5 Hz vibrato and an irregular wobble, silence, and a speaker bleeding the song with singing 2 dB and 20 dB above it.

Every measuring test runs twice, on the YIN stand-in and on SwiftF0 (the app's tracker, on the vendored onnxruntime-web in `vendor/onnxruntime-web/`), with the same 5-cent bar. The `sine_*` names are kept from the first fixtures, which were bare sines: SwiftF0 is trained on voices and reads bare sines less surely (up to 12.6 cents off at C5, and over a chord it hears the chord's root instead), so the fixtures sing with harmonics, as people do.
