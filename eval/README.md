# Coach eval

Unit tests, and the ship gate (docs/vocal-coach-spec.md, section 6), for Belt's pitch frames and findings (`js/coach`, built from `src/coach`).

## Unit tests

`node --test eval/test/*.test.mjs` runs the fixtures through the same code the app runs: resampler, streaming frames, feature extractor, schema check. `node eval/make-fixtures.mjs` rewrites `eval/fixtures/*.wav` (16 kHz mono) and `manifest.json`. They're deterministic.

The fixtures are voice-like held notes (harmonics falling off at 1/h, like a sung vowel; 3.5 s, past the 3 s the coach needs) at A3, E4 and C5. There are notes 15, 30 and 35 cents off, four 150 ms upward scoops and four clean onsets, a 5.5 Hz vibrato and an irregular wobble, silence, and a speaker bleeding the song with singing 2 dB and 20 dB above it. Every measuring test runs on both the YIN stand-in and SwiftF0 (the app's tracker, on the vendored onnxruntime-web) with the same 5-cent bar.

## The ship gate

`node eval/scorecard.mjs` runs SwiftF0 and the extractor over about 330 synthetic takes. It judges every finding against the truth and prints each section 6 gate against its target. It exits 1 if a gate fails. It takes about 2 minutes.

- `--verbose` lists every wrong finding and every miss.
- `--only=bleed,octave` runs only those classes.
- `--tracker=yin` uses the YIN stand-in instead of SwiftF0.
- `--set=flatSharp.cents=30` tries a different threshold without editing `src/coach/config.ts`.
- `--json=out.json` saves the numbers.

The takes come from `eval/suite.mjs`. They're built in memory from a fixed seed, so nothing large is committed and every run hears the same audio. `node eval/suite.mjs eval/out` writes them as WAVs to listen to (`eval/out/` is gitignored).

Each take is a voice-like singer singing a short melody in a random key and range:

- two formants, breath noise, slow drift and jitter on every note, and loudness shimmer;
- approaches from just below and falls at phrase ends;
- sometimes a speaker playing a backing track (bass, chord pads, kick and hats, a louder chorus, sometimes a guide melody or the original artist's voice, sometimes sung along with in unison).

The 9 classes are:

1. good takes
2. flat or sharp held notes (clear 32 to 46 cents, subtle 28 to 33, and near misses at 12 to 16 that must not be flagged)
3. scoops (up, down, and clean attacks)
4. unsteady notes
5. real vibrato
6. quiet, breathy singing
7. a speaker at 20, 10 and 5 dB under the voice, and the song alone
8. octave traps (a weak fundamental, every-other-cycle voices, a low voice over a bass)
9. unusable audio (silence, a room, mains hum, singing buried under the speaker, too little singing)

Every note is labelled with its true centre, worked out the way the extractor measures it, and with whether it has vibrato, a wobble or a scoop. A finding counts as right only if the labels back it up: the same note name, at that time, by about that much (see `eval/judge.mjs`).

## Real takes

Put labelled recordings in `eval/real/`. The folder is gitignored, so they never get committed. The scorecard picks them up automatically and reports them on their own rows. Any WAV works (PCM or float, mono or stereo, any rate). Add a `manifest.json`:

```json
{
  "clips": [
    {
      "file": "adrian-espresso-speaker.wav",
      "class": "bleed",
      "headphones": false,
      "intro_end": 2.4,
      "unusable": false,
      "notes": [
        { "t0": 12.1, "t1": 14.0, "note": "E4", "cents": -30 },
        { "t0": 20.3, "t1": 22.5, "note": "G4", "cents": 0, "vibrato_hz": 5.5 },
        { "t0": 30.0, "t1": 31.8, "note": "C4", "wobble": true },
        { "t0": 40.2, "t1": 40.9, "note": "D4", "scoop": "up" }
      ],
      "expect": [["flat_sustain"], ["win_vibrato"]]
    }
  ]
}
```

- `class` is one of the 9 above.
- `intro_end` is the second the singing starts, if there's an intro.
- `unusable: true` means the coach must stay quiet.
- `notes` are the notes worth judging, with the cents they're really off by.
- `expect` lists the findings that must appear. Each entry is a list of alternatives.

Findings on notes that aren't labelled count as wrong, so label every note a finding could be about.
