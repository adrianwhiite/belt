// The feature extractor: frame log in, Findings JSON out. Deterministic, on the device, no network.
// It only reports what a phone mic can measure reliably (pitch centre, sharp/flat lean, steadiness of held
// notes, scoops, vibrato, range, phrase length) and stays quiet when the recording can't support a claim:
// missing a flaw is fine, inventing one isn't. Every threshold lives in config.ts.
import { CONFIG, Config } from './config.js';
import { AbstainReason, Finding, Findings, FrameLog, Quality } from './types.js';

export interface ExtractInput {
  frames: FrameLog;
  takeId: string;
  song: { id: string; key?: string | null; reference?: string };
  headphones: boolean;
  // seconds (frame clock) when the first sung line starts: before it you aren't singing, so the mic hears
  // only the bleed. Leave out if unknown.
  introEnd?: number;
  // turns a frame time into song time for the findings (e.g. capture clock to video time)
  toSongTime?: (t: number) => number;
  config?: Config;
}

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const noteName = (midi: number): string => `${NAMES[((Math.round(midi) % 12) + 12) % 12]}${Math.floor(Math.round(midi) / 12) - 1}`;
export const centsOf = (hz: number): number => 1200 * Math.log2(hz / 440) + 6900; // midi × 100
const r1 = (x: number) => Math.round(x * 10) / 10;
const r2 = (x: number) => Math.round(x * 100) / 100;
function pct(sorted: number[], p: number): number {
  if (!sorted.length) return NaN;
  const i = Math.min(sorted.length - 1, Math.max(0, (sorted.length - 1) * p));
  const a = Math.floor(i), b = Math.ceil(i);
  return sorted[a] + (sorted[b] - sorted[a]) * (i - a);
}
const median = (xs: number[]) => pct([...xs].sort((a, b) => a - b), 0.5);
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const std = (xs: number[]) => { const m = mean(xs); return Math.sqrt(mean(xs.map((x) => (x - m) ** 2))); };

export interface Note {
  i0: number; // first frame of the note proper
  i1: number; // last frame (inclusive)
  a0: number; // first frame of its attack (a slide into it), = i0 when there's none
  t0: number;
  t1: number;
  dur: number;
  center: number; // cents (midi × 100)
  offCents: number; // from the nearest note
  name: string;
  conf: number;
  stdev: number | null; // held notes: wobble after removing drift and vibrato
  vibrato: { rate: number; extent: number; cycles: number } | null;
  scoop: { startCents: number; glideMs: number } | null;
}

// Vibrato: a regular wobble in the 4-8 Hz band. Found by autocorrelation of the detrended pitch, then
// measured with a least-squares sine at that rate.
export function vibratoOf(res: number[], fps: number, cfg: Config = CONFIG) {
  const n = res.length, V = cfg.vibrato;
  const e = res.reduce((a, x) => a + x * x, 0);
  if (n < fps * (V.minCycles / V.maxHz) || e <= 0) return null;
  const lo = Math.floor(fps / V.maxHz), hi = Math.ceil(fps / V.minHz);
  let best = -1, bl = -1;
  const ac = (L: number) => { let s = 0; for (let i = 0; i + L < n; i++) s += res[i] * res[i + L]; return s / e * (n / (n - L)); };
  const acs: number[] = [];
  for (let L = lo - 1; L <= hi + 1; L++) acs[L] = L > 0 && L < n ? ac(L) : -1;
  for (let L = lo; L <= hi; L++) if (acs[L] > best && acs[L] >= acs[L - 1] && acs[L] >= acs[L + 1]) { best = acs[L]; bl = L; }
  if (bl < 0 || best < V.minCorrelation) return null;
  const a = acs[bl - 1], b = acs[bl], c = acs[bl + 1], den = a + c - 2 * b;
  const lag = den ? bl + (a - c) / (2 * den) : bl, rate = fps / lag;
  // least-squares sine at that rate
  let ss = 0, cc = 0, sc = 0, ys = 0, yc = 0;
  for (let i = 0; i < n; i++) { const w = 2 * Math.PI * rate * i / fps, s = Math.sin(w), co = Math.cos(w); ss += s * s; cc += co * co; sc += s * co; ys += res[i] * s; yc += res[i] * co; }
  const det = ss * cc - sc * sc; if (!det) return null;
  const A = (ys * cc - yc * sc) / det, B = (yc * ss - ys * sc) / det, amp = Math.hypot(A, B);
  const fit = res.map((_, i) => { const w = 2 * Math.PI * rate * i / fps; return A * Math.sin(w) + B * Math.cos(w); });
  return { rate, extent: 2 * amp, cycles: (n / fps) * rate, fit };
}

// residual after taking out the straight-line drift
function detrend(xs: number[]): number[] {
  const n = xs.length, mx = (n - 1) / 2, my = mean(xs);
  let sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) { sxy += (i - mx) * (xs[i] - my); sxx += (i - mx) ** 2; }
  const k = sxx ? sxy / sxx : 0;
  return xs.map((x, i) => x - (my + k * (i - mx)));
}

// What the extractor saw, for the eval: the findings, plus the notes it measured and the frames it trusted.
export interface Analysis { findings: Findings; notes: Note[]; usable: boolean[]; floor: number }

export function extractFindings(input: ExtractInput): Findings { return analyzeTake(input).findings; }

export function analyzeTake(input: ExtractInput): Analysis {
  const cfg = input.config ?? CONFIG, F = input.frames, n = F.t.length, P = cfg.frame.period;
  const map = input.toSongTime ?? ((t: number) => t), toSong = (t: number) => Math.max(0, map(t));
  const voiced = F.f0.map((f, i) => F.c[i] >= cfg.voicing.confidence && f >= cfg.voicing.minHz && f <= cfg.voicing.maxHz);

  // 1. the bleed floor: the intro if there's one to listen to, otherwise the frames with no singing in them
  const intro: number[] = [];
  if (input.introEnd != null && n && input.introEnd - F.t[0] >= cfg.bleed.minIntroS) for (let i = 0; i < n && F.t[i] < input.introEnd; i++) intro.push(F.db[i]);
  const quiet = intro.length ? intro : F.db.filter((_, i) => !voiced[i]);
  const floor = Math.max(cfg.bleed.floorMinDb, quiet.length ? pct([...quiet].sort((a, b) => a - b), cfg.bleed.floorPercentile) : cfg.bleed.floorMinDb);
  const margin = input.headphones ? cfg.bleed.marginHeadphonesDb : cfg.bleed.marginSpeakerDb;
  const usable = voiced.map((v, i) => v && F.db[i] >= floor + margin);


  // 2. sections to stay quiet about: singing that isn't clearly above the bleed, or loud sound with no pitch
  const abstained: Findings['abstained'] = [];
  if (n) {
    const W = Math.max(1, Math.round(cfg.abstain.windowS / P));
    for (let s = 0; s < n; s += W) {
      const e = Math.min(n, s + W); let v = 0, u = 0, loud = 0;
      for (let i = s; i < e; i++) { if (voiced[i]) v++; if (usable[i]) u++; if (F.db[i] >= floor + margin) loud++; }
      let reason: AbstainReason | null = null;
      if (v >= cfg.abstain.minVoicedShare * (e - s) && u / v < cfg.abstain.bleedUsableShare) reason = 'speaker_bleed';
      else if (loud >= cfg.abstain.loudShare * (e - s) && v / Math.max(1, loud) < cfg.abstain.pitchedShare) reason = 'low_confidence';
      if (!reason) continue;
      for (let i = s; i < e; i++) usable[i] = false;
      const a = r1(toSong(F.t[s])), b = r1(toSong(F.t[e - 1] + P)), last = abstained[abstained.length - 1];
      if (last && last.reason === reason && Math.abs(last.t_end - a) < P * 2 + 0.05) last.t_end = b; else abstained.push({ t_start: a, t_end: b, reason });
    }
  }

  // 3. how good was the recording?
  const vN = voiced.filter(Boolean).length, uIdx = usable.flatMap((u, i) => (u ? [i] : []));
  const snr = uIdx.length ? Math.round(median(uIdx.map((i) => F.db[i])) - floor) : null;
  const usablePct = vN ? r2(uIdx.length / vN) : 0;
  const Q = cfg.quality;
  const quality: Quality = snr != null && snr >= Q.good.snrDb && usablePct >= Q.good.usable ? 'good' : snr != null && snr >= Q.fair.snrDb && usablePct >= Q.fair.usable ? 'fair' : 'poor';
  const capture = { headphones: input.headphones, bleed_snr_db: snr, usable_voiced_pct: usablePct, quality };
  const empty = (reason: AbstainReason): Findings => ({
    take_id: input.takeId, song: { id: input.song.id, key: input.song.key ?? null, reference: input.song.reference ?? 'none' }, capture,
    summary: { median_abs_cents: null, bias_cents: null, in_tune_pct_25c: null, range: null, longest_phrase_s: 0 },
    findings: [], abstained: n ? [{ t_start: r1(toSong(F.t[0])), t_end: r1(toSong(F.t[n - 1] + P)), reason }] : [], drill: null,
  });
  if (uIdx.length * P < Q.minUsableS) return { findings: empty(vN * P >= Q.minUsableS ? 'speaker_bleed' : 'too_little_singing'), notes: [], usable, floor };
  if (quality === 'poor') return { findings: empty(snr != null && snr < Q.fair.snrDb ? 'speaker_bleed' : 'low_confidence'), notes: [], usable, floor };

  // 4. notes
  const notes = notesOf(F, usable, cfg);

  // 5. findings, fixes first (f1, f2…) then wins (w1, w2…)
  const fixes: Finding[] = [], wins: Finding[] = [];
  const ok = (f: Finding) => f.confidence >= cfg.findings.minConfidence;
  const span = (nt: Note) => ({ t_start: r1(toSong(nt.t0)), t_end: r1(toSong(nt.t1)) });
  const measured = notes.filter((nt) => nt.dur >= cfg.center.minS);
  const long = measured.filter((nt) => nt.dur >= cfg.sustain.longS);
  // sharp or flat: one long note, or the same note 3+ times
  const offOk = (nt: Note) => Math.abs(nt.offCents) >= cfg.flatSharp.cents && Math.abs(nt.offCents) <= cfg.flatSharp.maxCents;
  const off = long.filter(offOk).sort((a, b) => Math.abs(b.offCents) - Math.abs(a.offCents)).slice(0, cfg.flatSharp.maxFindings);
  for (const nt of off) fixes.push({ id: '', type: nt.offCents < 0 ? 'flat_sustain' : 'sharp_sustain', ...span(nt), note: nt.name, center_cents: Math.round(nt.offCents), confidence: r2(nt.conf) });
  if (!off.length) {
    const groups = new Map<string, Note[]>();
    for (const nt of measured) if (offOk(nt)) { const k = nt.name + (nt.offCents < 0 ? '-' : '+'); groups.set(k, [...(groups.get(k) ?? []), nt]); }
    const g = [...groups.values()].filter((x) => x.length >= cfg.flatSharp.minRepeats).sort((a, b) => b.length - a.length)[0];
    if (g) { const c = median(g.map((x) => x.offCents)); fixes.push({ id: '', type: c < 0 ? 'flat_sustain' : 'sharp_sustain', t_start: r1(toSong(g[0].t0)), t_end: r1(toSong(g[0].t1)), note: g[0].name, count: g.length, center_cents: Math.round(c), confidence: r2(mean(g.map((x) => x.conf))) }); }
  }
  // unsteady held notes (vibrato doesn't count as unsteady)
  const shaky = measured.filter((nt) => nt.dur >= cfg.sustain.minS && !nt.vibrato && nt.stdev != null && nt.stdev >= cfg.sustain.unstableStdCents);
  const shakyLong = shaky.filter((nt) => nt.dur >= cfg.sustain.longS).sort((a, b) => (b.stdev ?? 0) - (a.stdev ?? 0))[0];
  if (shakyLong) fixes.push({ id: '', type: 'unstable_sustain', ...span(shakyLong), note: shakyLong.name, stdev_cents: Math.round(shakyLong.stdev ?? 0), confidence: r2(shakyLong.conf) });
  else if (shaky.length >= cfg.flatSharp.minRepeats) fixes.push({ id: '', type: 'unstable_sustain', count: shaky.length, stdev_cents: Math.round(median(shaky.map((x) => x.stdev ?? 0))), confidence: r2(mean(shaky.map((x) => x.conf))) });
  // scooping into notes, 3+ times the same way (up from below, or down from above)
  const ups = notes.filter((nt) => nt.scoop && nt.scoop.startCents < 0), downs = notes.filter((nt) => nt.scoop && nt.scoop.startCents > 0);
  const scoops = ups.length >= downs.length ? ups : downs;
  if (scoops.length >= cfg.scoop.minRepeats) fixes.push({ id: '', type: 'scoop_onset', count: scoops.length, median_start_cents: Math.round(median(scoops.map((x) => x.scoop!.startCents))), median_glide_ms: Math.round(median(scoops.map((x) => x.scoop!.glideMs))), confidence: r2(mean(scoops.map((x) => x.conf))) });
  // a lean across the whole take
  const biasCents = measured.length ? mean(measured.map((x) => x.offCents)) : NaN;
  if (measured.length >= cfg.bias.minNotes && Math.abs(biasCents) >= cfg.bias.minAbsCents && !fixes.some((f) => f.type === 'flat_sustain' || f.type === 'sharp_sustain'))
    fixes.push({ id: '', type: biasCents < 0 ? 'flat_tendency' : 'sharp_tendency', count: measured.length, bias_cents: Math.round(biasCents), confidence: r2(mean(measured.map((x) => x.conf))) });
  // wins: real vibrato, and a long note held steady and in tune
  // (like every finding: one long note, or the same thing three times)
  const vibs = measured.filter((nt) => nt.vibrato).sort((a, b) => b.dur - a.dur);
  const vib = vibs[0] && (vibs[0].dur >= cfg.sustain.longS || vibs.length >= cfg.flatSharp.minRepeats) ? vibs[0] : null;
  if (vib) wins.push({ id: '', type: 'win_vibrato', ...span(vib), note: vib.name, rate_hz: r1(vib.vibrato!.rate), extent_cents: Math.round(vib.vibrato!.extent), confidence: r2(vib.conf) });
  const steady = long.filter((nt) => nt.stdev != null && nt.stdev <= cfg.sustain.stableStdCents && Math.abs(nt.offCents) <= cfg.sustain.praiseMaxOffCents).sort((a, b) => (a.stdev ?? 0) - (b.stdev ?? 0))[0];
  if (steady) wins.push({ id: '', type: 'win_stable_sustain', ...span(steady), note: steady.name, stdev_cents: Math.round(steady.stdev ?? 0), confidence: r2(steady.conf) });
  const findings = [...fixes.filter(ok).map((f, i) => ({ ...f, id: `f${i + 1}` })), ...wins.filter(ok).map((f, i) => ({ ...f, id: `w${i + 1}` }))];

  // 6. the summary
  const offs = measured.map((x) => x.offCents);
  const cents = uIdx.map((i) => centsOf(F.f0[i])).sort((a, b) => a - b);
  let longest = 0;
  for (let k = 0; k < uIdx.length;) {
    let j = k;
    while (j + 1 < uIdx.length && F.t[uIdx[j + 1]] - F.t[uIdx[j]] < cfg.phrase.gapS) j++;
    longest = Math.max(longest, F.t[uIdx[j]] + P - F.t[uIdx[k]]); k = j + 1;
  }
  const summary: Findings['summary'] = {
    median_abs_cents: offs.length ? Math.round(median(offs.map(Math.abs))) : null,
    bias_cents: offs.length ? Math.round(biasCents) : null,
    in_tune_pct_25c: offs.length ? r2(offs.filter((x) => Math.abs(x) <= cfg.inTuneCents).length / offs.length) : null,
    range: cents.length >= 8 ? { low: noteName(pct(cents, cfg.range.lowPct) / 100), high: noteName(pct(cents, cfg.range.highPct) / 100) } : null,
    longest_phrase_s: r1(longest),
  };

  // 7. the fix drill: the first sharp or flat held note
  const target = findings.find((f) => (f.type === 'flat_sustain' || f.type === 'sharp_sustain') && f.note && f.t_start != null);
  const drill: Findings['drill'] = target ? {
    type: 'pitch_lock', finding_id: target.id, target_note: target.note!, tolerance_cents: cfg.drill.toleranceCents,
    hold_s: cfg.drill.holdS, reps: cfg.drill.reps, retry_seek_s: r1(Math.max(0, (target.t_start ?? 0) - cfg.drill.leadInS)),
  } : null;

  return { findings: { take_id: input.takeId, song: { id: input.song.id, key: input.song.key ?? null, reference: input.song.reference ?? 'none' }, capture, summary, findings, abstained, drill }, notes, usable, floor };
}

// Notes: runs of usable frames (octave slips taken out, which also clears them in `usable`), split where the (smoothed) pitch moves away and stays away. A short slide
// right before a note, from below, is kept as that note's attack (that's where scoops show up).
export function notesOf(F: FrameLog, usable: boolean[], cfg: Config = CONFIG): Note[] {
  const P = cfg.frame.period, fps = 1 / P, N = cfg.notes, n = F.t.length;
  const cents = F.f0.map((f, i) => (usable[i] ? centsOf(f) : NaN));
  // runs of usable frames, allowing short drop-outs
  const runs: number[][] = [];
  let cur: number[] = [], miss = 0;
  for (let i = 0; i < n; i++) {
    if (usable[i]) { cur.push(i); miss = 0; }
    else if (cur.length && ++miss > N.maxDropFrames) { runs.push(cur); cur = []; miss = 0; }
  }
  if (cur.length) runs.push(cur);
  const segs: number[][] = [];
  const h = N.smoothFrames >> 1, smoothed = (xs: number[]) => xs.map((_, k) => median(xs.slice(Math.max(0, k - h), k + h + 1)));
  for (let run of runs) {
    // octave slips: a frame far from its neighbours' median is dropped (and no longer counts as usable)
    let sm0 = smoothed(run.map((i) => cents[i]));
    run = run.filter((i, k) => { const ok = Math.abs(cents[i] - sm0[k]) <= N.spikeCents; if (!ok) { usable[i] = false; cents[i] = NaN; } return ok; });
    if (!run.length) continue;
    const raw = run.map((i) => cents[i]), sm = smoothed(raw);
    let start = 0, away = 0, ref: number[] = [sm[0]];
    for (let k = 1; k < sm.length; k++) {
      const m = median(ref);
      if (Math.abs(sm[k] - m) > N.splitCents) {
        if (++away >= N.splitFrames) { const cut = k - away + 1; segs.push(run.slice(start, cut)); start = cut; ref = sm.slice(cut, k + 1); away = 0; }
      } else { away = 0; ref.push(sm[k]); if (ref.length > 40) ref.shift(); }
    }
    segs.push(run.slice(start));
  }
  const notes: Note[] = [];
  let prevNote: Note | null = null;
  for (let s = 0; s < segs.length; s++) {
    const idx = segs[s], prev = segs[s - 1];
    let a0 = idx[0];
    // a short slide right before it, rising from below, is this note's attack (not a note of its own)
    if (prev && idx.length * P >= N.minNoteS && isSlideInto(prev, idx, cents, cfg) && idx[0] - prev[prev.length - 1] <= N.maxDropFrames + 1) {
      a0 = prev[0];
      if (prevNote && prevNote.i0 === prev[0]) notes.pop();
    }
    if (idx.length * P < N.minNoteS) { prevNote = null; continue; }
    prevNote = measureNote(F, cents, idx, a0, cfg, fps);
    notes.push(prevNote);
  }
  return notes;
}

// a slide, not a short note: it moves (rather than sitting on a pitch), toward the note, from well below or above it
function isSlideInto(prev: number[], idx: number[], cents: number[], cfg: Config): boolean {
  const P = cfg.frame.period, S = cfg.scoop;
  if (prev.length * P > S.maxAttackS) return false;
  const pc = prev.map((i) => cents[i]).filter(Number.isFinite), nc = idx.slice(0, 12).map((i) => cents[i]).filter(Number.isFinite);
  if (pc.length < 2 || !nc.length) return false;
  const moves = Math.max(...pc) - Math.min(...pc), toward = (pc[pc.length - 1] - pc[0]) * Math.sign(median(nc) - pc[0]), away = Math.abs(median(nc) - pc[0]);
  return moves >= S.minAttackMoveCents && toward > 0 && away >= S.startCents && away <= S.maxStartCents;
}

function measureNote(F: FrameLog, cents: number[], idx: number[], a0: number, cfg: Config, fps: number): Note {
  const P = cfg.frame.period, C = cfg.center;
  const t0 = F.t[idx[0]], t1 = F.t[idx[idx.length - 1]] + P, dur = t1 - t0;
  // the steady part: past the attack, before the release; then its middle 60%
  const steady = idx.filter((i) => F.t[i] >= t0 + C.skipOnsetS && F.t[i] + P <= t1 - C.releaseS);
  const body = steady.length >= 3 ? steady : idx;
  const trim = Math.floor(body.length * (1 - C.middleFrac) / 2), mid = body.slice(trim, body.length - trim);
  const center = median(mid.map((i) => cents[i]));
  const near = Math.round(center / 100) * 100;
  const conf = mean(idx.map((i) => F.c[i]));
  // steadiness: drift taken out, then vibrato taken out (vibrato isn't unsteady)
  let stdev: number | null = null, vibrato: Note['vibrato'] = null;
  if (dur >= cfg.sustain.minS && body.length >= 8) {
    const res = detrend(body.map((i) => cents[i]));
    const v = vibratoOf(res, fps, cfg), V = cfg.vibrato;
    if (v && v.rate >= V.minHz && v.rate <= V.maxHz && v.cycles >= V.minCycles && v.extent >= V.minExtentCents && v.extent <= V.maxExtentCents) {
      vibrato = { rate: v.rate, extent: v.extent, cycles: v.cycles };
      stdev = std(res.map((x, k) => x - v.fit[k]));
    } else stdev = std(res);
  }
  // a scoop: the attack starts well below (or above) the note and takes a while to arrive
  let scoop: Note['scoop'] = null;
  const S = cfg.scoop, startF = a0;
  if (Number.isFinite(cents[startF])) {
    const startCents = cents[startF] - center;
    if (Math.abs(startCents) >= S.startCents && Math.abs(startCents) <= S.maxStartCents) {
      let land = -1;
      for (let i = startF; i <= idx[idx.length - 1]; i++) if (Number.isFinite(cents[i]) && Math.abs(cents[i] - center) <= S.landWithinCents) { land = i; break; }
      const glideMs = land >= 0 ? (F.t[land] - F.t[startF]) * 1000 : NaN;
      if (glideMs >= S.minGlideMs) scoop = { startCents, glideMs };
    }
  }
  return { i0: idx[0], i1: idx[idx.length - 1], a0, t0, t1, dur, center, offCents: center - near, name: noteName(near / 100), conf, stdev, vibrato, scoop };
}
