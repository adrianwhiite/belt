# Coach eval

Synthetic fixtures with a known answer, and unit tests for Belt's pitch frames and findings (`js/coach`, built from `src/coach`).

- `node eval/make-fixtures.mjs` writes `eval/fixtures/*.wav` (16 kHz mono) and `manifest.json` (what each should produce). Deterministic.
- `node --test eval/test/*.test.mjs` runs them through the same code the app runs: resampler, streaming frames, feature extractor, schema check.

Fixtures: held sines (A3, E4, C5), notes 15/30/35 cents off, four 150 ms upward scoops and four clean onsets, 5.5 Hz vibrato and an irregular wobble, silence, and a speaker bleeding the song with singing 2 dB and 20 dB above it.

The tests use the YIN stand-in until onnxruntime-web is vendored; then the same tests run on SwiftF0.
