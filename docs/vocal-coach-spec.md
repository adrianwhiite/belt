# Belt AI Vocal Coach: Technical Spec

North-star technical specification for Belt's AI vocal coaching feature (`letsbelt.com`).
**Core rule:** Measure with deterministic signal processing in the browser. Use the LLM only to phrase verified findings. Raw audio never leaves the device by default, and the LLM never listens to audio.

---

## 1. Architecture Overview

Everything before the Supabase Edge Function runs on the user's device:

1. **Mic Capture:** `getUserMedia` with `echoCancellation: false`, `noiseSuppression: false`, `autoGainControl: false`. Read back `track.getSettings()` and log what the browser actually applied. On iOS Safari, set `navigator.audioSession.type = 'play-and-record'` when available.
2. **AudioWorklet -> Web Worker:** Copy mic frames into a `SharedArrayBuffer` ring buffer (fallback: `postMessage`) for a dedicated Web Worker.
3. **Pitch Model (SwiftF0):** Run the MIT-licensed SwiftF0 ONNX model (`https://github.com/lars76/swift-f0`) via `onnxruntime-web` (WASM backend) at 16 kHz, 16 ms hop.
   - Keep the existing fast DSP tracker (e.g. MPM) for the live pitch dot if it already feels snappier.
   - SwiftF0 frames (`t`, `f0_hz`, `confidence`, `rms_db`) are the single source of truth for scoring and coaching.
   - Note: ~11K frames for a 3-minute song (~a few hundred KB in memory).
4. **Feature Extractor (Pure TypeScript, on-device):** Segments notes from the frame log, applies bleed/confidence gating, and emits a small, auditable **Findings JSON** object. Results numbers render immediately on song end with zero network wait.
5. **Coach Layer (Supabase Edge Function, Milestone 3+):** Receives **Findings JSON only**, calls a text-only LLM (Claude Haiku 4.5 class) with strict JSON schema output, runs a deterministic validator, and streams back one headline, one win, one fix, and a drill intro.
6. **Interactive Fix Loop (Milestone 4+):** 30-second "Fix this" Pitch Lock drill (synthesized Web Audio target tone, 3 reps) followed by `seekTo` a couple of seconds before the flagged phrase to re-measure and celebrate the delta.

### Supabase Data Model (Planned)
- `takes` / `findings`: Store the Findings JSON per take for analytics and evals.
- `songs`: Add `key`, `mode`, `bpm`, `typical_range`, optional `reference_id`.
- `song_reference` (v1.5+): Owned or licensed note lists (`start`, `end`, `midi`) for a curated top 25-50 songs. Never extract or store audio from YouTube videos (forbidden by YouTube Developer Policies).

---

## 2. Mic, Bleed & Abstain Rules

- **Never rely on browser echo cancellation or noise suppression.** Noise suppression treats sustained sung notes as stationary noise and fades them; Chrome's `echoCancellation: 'all'` can suppress mic speech for ~1.2 s when playback starts.
- **Headphones toggle:** Add a one-tap "Headphones on?" toggle before singing (browsers cannot reliably detect headphones) to set gating strictness.
- **Bleed floor measurement:** During the instrumental intro while the user is silent, record mic RMS and pitch confidence to establish the bleed floor. Exclude frames that are not clearly louder than the bleed floor.
- **Bluetooth:** Pitch coaching works fine, but timing claims must stay off unless output latency is calibrated.
- **Honest abstains:** If bleed or confidence is poor on a section, record it in `abstained` and skip coaching it. Missing a flaw is fine; inventing one kills trust.

---

## 3. What Belt May and May Not Claim

### Allowed (Deterministic, Measurable on Phone Mic)
| Metric | Computation (Starting Thresholds, Tune via Eval) |
| --- | --- |
| Pitch center per note | Median cents over middle 60% of a note (skip first 120 ms and release) vs target note |
| Sharp/flat tendency | Signed mean of note centers across 10+ confident notes |
| Sustain stability | Std dev of detrended cents in sustains >= 400 ms, vibrato band (4-8 Hz) removed |
| Scooping into notes | Onset starts 100+ cents below center and takes 120+ ms to land within 25 cents |
| Vibrato rate & width | Periodic 4-8 Hz modulation, 3+ cycles, extent 30-150 cents (praise, never flag as unstable) |
| Range used | 5th to 95th percentile of confident notes |
| Phrase length & gaps | Voiced runs split by 250+ ms of silence |
| Loudness dynamics | Relative RMS only (AGC off), never absolute dB |
| Timing (v1.5+ only) | Only with a reference melody + output-latency calibration |

### Forbidden (Never Claim)
- Breathiness / breath support / diaphragm
- Tension / strain / vocal health
- Resonance / placement / nasality / vowels
- Chest voice / head voice / mix / register

### Gating Rules for Emitting a Finding
Emit a finding only if:
1. Frame confidence is above threshold.
2. Segment is at least 300 ms and inside a bleed-safe region.
3. Either one long note (>= 1.5 s) or 3+ repeats of the same pattern.
4. Otherwise abstain.

---

## 4. Findings JSON Shape (`docs/findings.schema.json`)

```json
{
  "take_id": "tk_8f2",
  "song": { "id": "espresso", "key": "C major", "reference": "none" },
  "capture": {
    "headphones": true,
    "bleed_snr_db": 24,
    "usable_voiced_pct": 0.83,
    "quality": "good"
  },
  "summary": {
    "median_abs_cents": 19,
    "bias_cents": -12,
    "in_tune_pct_25c": 0.71,
    "range": { "low": "A2", "high": "E4" },
    "longest_phrase_s": 6.4
  },
  "findings": [
    {
      "id": "f1",
      "type": "flat_sustain",
      "t_start": 78.2,
      "t_end": 80.9,
      "note": "E4",
      "center_cents": -34,
      "confidence": 0.94
    },
    {
      "id": "f2",
      "type": "scoop_onset",
      "count": 7,
      "median_start_cents": -180,
      "median_glide_ms": 160,
      "confidence": 0.91
    },
    {
      "id": "w1",
      "type": "win_stable_sustain",
      "t_start": 41.0,
      "t_end": 43.6,
      "note": "C4",
      "stdev_cents": 8,
      "confidence": 0.96
    }
  ],
  "abstained": [
    { "t_start": 120.0, "t_end": 134.5, "reason": "speaker_bleed" }
  ],
  "drill": {
    "type": "pitch_lock",
    "finding_id": "f1",
    "target_note": "E4",
    "tolerance_cents": 25,
    "hold_s": 1.5,
    "reps": 3,
    "retry_seek_s": 76.0
  }
}
```

---

## 5. LLM Coach & Validator Contract (Milestone 3)

**System Prompt:**
- Input: `FINDINGS` JSON only (never audio).
- Output JSON: `{ headline, win: { finding_id, text }, fix: { finding_id, text }, drill_intro }`.
- Every sentence must map to one `finding_id` in `FINDINGS`.
- Use only numbers, notes, and timestamps that appear in that finding (round cents to nearest 5).
- Never mention: `breath support`, `diaphragm`, `tension`, `strain`, `resonance`, `placement`, `chest voice`, `head voice`, `nasal`, `vowels`, or health claims.
- If no fix has `confidence >= 0.85`, say the take was clean and offer a harder song.
- Max 2 short sentences per field. Playful, specific, no generic praise.

**Deterministic Server Validator (runs before UI sees output):**
- Validate JSON schema, `finding_id` existence, numeric subset check against the referenced finding, and banned-term regex.
- On failure: 1 retry, then fall back to a deterministic templated line built directly from the finding.

---

## 6. Accuracy Ship Gate (Pre-Release)

Target ~300 labeled clips across 9 classes (good takes, flat/sharp sustains, scoops, unstable sustains, real vibrato, quiet/breathy, speaker bleed at 20/10/5 dB SNR, octave traps):
- Finding precision: >= 95% overall, >= 90% per class
- False flat/sharp on good takes: <= 2%
- Finding recall: >= 80%
- Note-center MAE on sustained notes: <= 10 cents
- Octave-error rate: < 0.5% of frames
- Abstain rate on unusable audio: >= 90%
- LLM faithfulness (validator pass): 100%

---

## 7. Build Order

- **M0:** Eval fixtures + scorer harness (start with synthetic sine/glide/vibrato fixtures, expand to recorded takes).
- **M1:** Deterministic telemetry: raw mic capture, AudioWorklet, SwiftF0 in Web Worker, frame log, pure TypeScript feature extractor + `docs/findings.schema.json`. (No LLM yet.)
- **M2:** Bleed gating, abstains, and threshold tuning against the eval harness.
- **M3:** Supabase Edge Function coach (Haiku 4.5 class), deterministic validator, templated fallback, post-song coach card UI.
- **M4:** 30-second "Fix this" Pitch Lock drill (Web Audio tone) + `seekTo` phrase retry with delta celebration.
- **M5:** Key/mode metadata for full song shelf + owned/licensed reference note lists for top 25.
- **v2:** Standalone Coach Mode drills (Range Finder, Pitch Lock, Interval Jumps, Sustain).