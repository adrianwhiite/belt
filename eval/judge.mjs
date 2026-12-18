// Judges what the extractor said about one take against what is really in it (its note labels). A finding counts
// as right only if the audio backs it up: the right kind of note, at that time, with that name, by about that much.
import { centsOf } from '../js/coach/index.js';

const ov = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
// the labelled notes a located finding is about: overlapping it by half, with the same note name
function about(f, clip, pred) {
  if (f.t_start == null || f.t_end == null) return [];
  return clip.labels.filter((l) => ov(f.t_start, f.t_end, l.t0, l.t1) >= 0.5 * Math.min(f.t_end - f.t_start, l.t1 - l.t0) && l.note === f.note && pred(l));
}
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

// how far a reported number may be from the truth and still be right
export const TOL = { offCents: 18, centerCents: 12, biasCents: 10, rateHz: 1, inTune: 25 };

// is this finding true of this take? [ok, why-not]
export function correct(f, clip) {
  if (clip.unusable || !clip.labels.length) return [false, 'nothing to coach in this take'];
  const has = (pred) => about(f, clip, pred).length > 0;
  switch (f.type) {
    case 'flat_sustain': case 'sharp_sustain': {
      const s = f.type === 'flat_sustain' ? -1 : 1;
      return has((l) => s * l.cents >= TOL.offCents && Math.abs(f.center_cents - l.cents) <= TOL.centerCents) ? [true] : [false, `no ${f.note} that far ${s < 0 ? 'flat' : 'sharp'} there`];
    }
    case 'flat_tendency': case 'sharp_tendency': {
      const s = f.type === 'flat_tendency' ? -1 : 1, m = mean(clip.labels.filter((l) => l.center).map((l) => l.cents));
      return s * m >= TOL.biasCents && Math.abs(f.bias_cents - m) <= TOL.centerCents ? [true] : [false, `the take leans ${m.toFixed(0)} cents`];
    }
    case 'unstable_sustain':
      if (f.t_start != null) return has((l) => l.wobble) ? [true] : [false, `${f.note} there is steady`];
      return clip.labels.filter((l) => l.wobble).length >= Math.ceil((f.count * 2) / 3) ? [true] : [false, `${f.count} unsteady notes, ${clip.labels.filter((l) => l.wobble).length} really`];
    case 'scoop_onset': {
      const dir = f.median_start_cents < 0 ? 'up' : 'down', real = clip.labels.filter((l) => l.scoop === dir).length;
      return real >= Math.max(3, Math.ceil((f.count * 2) / 3)) ? [true] : [false, `${f.count} scoops ${dir}, ${real} really`];
    }
    case 'win_vibrato': return has((l) => l.vib && Math.abs(f.rate_hz - l.vib.rate) <= TOL.rateHz) ? [true] : [false, `no vibrato on ${f.note} there`];
    case 'win_stable_sustain': return has((l) => !l.wobble && Math.abs(l.cents) <= TOL.inTune) ? [true] : [false, `${f.note} there isn't steady and in tune`];
  }
  return [false, 'unknown finding'];
}

// everything the scorecard counts for one take
export function judge(clip, A, frames) {
  const out = { clip, findings: [], hits: [], misses: [], mae: [], used: 0, octave: 0, stray: 0, abstained: false, error: null };
  if (!A || !A.findings) { out.error = 'no findings (schema check failed)'; out.misses = clip.expect; return out; }
  const F = A.findings;
  for (const f of F.findings) { const [ok, why] = correct(f, clip); out.findings.push({ f, ok, why }); }
  for (const g of clip.expect) (out.findings.some((x) => x.ok && g.includes(x.f.type)) ? out.hits : out.misses).push(g);
  out.abstained = F.findings.length === 0 && F.abstained.length > 0;
  // note centres on sustained notes (a second or more, with a clear centre)
  for (const l of clip.labels) {
    if (!l.center || l.t1 - l.t0 < 1) continue;
    let best = null, bo = 0;
    for (const nt of A.notes) { const o = ov(nt.t0, nt.t1, l.t0, l.t1); if (o > bo) { bo = o; best = nt; } }
    if (best && bo >= 0.5 * (l.t1 - l.t0)) out.mae.push(Math.abs(best.center - (l.midi * 100 + l.cents)));
  }
  // frames the extractor trusted: how many were an octave (or more) out, and how many weren't the singer at all
  if (A.notes.length) for (let i = 0; i < frames.t.length; i++) {
    if (!A.usable[i]) continue;
    const t = frames.t[i], l = clip.labels.find((l) => t >= l.t0 + 0.05 && t <= l.t1 - 0.05);
    if (l) { out.used++; if (Math.abs(centsOf(frames.f0[i]) - (l.midi * 100 + l.cents)) > 600) out.octave++; }
    else if (!clip.labels.some((l) => t >= l.t0 - 0.12 && t <= l.t1 + 0.12)) out.stray++;
  }
  return out;
}
