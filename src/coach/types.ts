// The frame log (one row every 16 ms) and the Findings JSON (docs/findings.schema.json).

export type Tracker = 'swiftf0' | 'yin';

export interface FrameLog {
  t: number[]; // seconds, on the clock the caller chose
  f0: number[]; // Hz, 0 when there's no pitch
  c: number[]; // confidence 0..1
  db: number[]; // loudness of the 32 ms around the frame, dB
  tracker: Tracker;
}

export type Quality = 'good' | 'fair' | 'poor';
export type AbstainReason = 'speaker_bleed' | 'low_confidence' | 'too_little_singing';

export type FindingType =
  | 'flat_sustain'
  | 'sharp_sustain'
  | 'unstable_sustain'
  | 'scoop_onset'
  | 'flat_tendency'
  | 'sharp_tendency'
  | 'win_stable_sustain'
  | 'win_vibrato';

export interface Finding {
  id: string;
  type: FindingType;
  confidence: number;
  t_start?: number;
  t_end?: number;
  note?: string;
  count?: number;
  center_cents?: number;
  bias_cents?: number;
  stdev_cents?: number;
  median_start_cents?: number;
  median_glide_ms?: number;
  rate_hz?: number;
  extent_cents?: number;
}

export interface Findings {
  take_id: string;
  song: { id: string; key: string | null; reference: string };
  capture: { headphones: boolean; bleed_snr_db: number | null; usable_voiced_pct: number; quality: Quality };
  summary: {
    median_abs_cents: number | null;
    bias_cents: number | null;
    in_tune_pct_25c: number | null;
    range: { low: string; high: string } | null;
    longest_phrase_s: number;
  };
  findings: Finding[];
  abstained: { t_start: number; t_end: number; reason: AbstainReason }[];
  drill: {
    type: 'pitch_lock';
    finding_id: string;
    target_note: string;
    tolerance_cents: number;
    hold_s: number;
    reps: number;
    retry_seek_s: number;
  } | null;
}
