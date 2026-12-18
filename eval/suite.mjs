// The ship-gate suite (docs/vocal-coach-spec.md, section 6): about 300 synthetic takes across the 9 classes, built
// in memory (no WAVs to commit) from a fixed seed, so every run hears exactly the same audio.
//
// Each take is a voice-like singer (harmonics shaped by two formants, breath noise, slow pitch drift and jitter,
// loudness shimmer) singing a short melody in a random key and range, optionally over a speaker playing a backing
// track (bass line, chord pads, kick and hats, a louder chorus), in a room. Every note carries its true label: its
// centre in cents (worked out with the same rule the extractor uses: the median of the middle 60%, past the attack
// and before the release), and whether it has vibrato, a wobble or a scoop. The scorecard judges every finding
// against those labels, so a finding is right because the audio has it, not because a clip's name says so.
//
// node eval/suite.mjs [dir] writes the takes as WAVs (and labels.json) to listen to.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

export const SR = 16000;
const TAU = 2 * Math.PI;
const hz = (cents) => 440 * 2 ** ((cents - 6900) / 1200); // cents = midi × 100
const dbAmp = (d) => 10 ** (d / 20);
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const nameOf = (cents) => { const m = Math.round(cents / 100); return `${NAMES[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`; };

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const smooth = (f) => f * f * (3 - 2 * f);
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN; };

// how much a pitch curve wanders over a note's held part, drift taken out (the extractor's steadiness measure)
function wanderOf(cv, dur) {
  const xs = []; for (let t = 0.12; t + 0.016 <= dur - 0.06; t += 0.016) xs.push(cv(t));
  const n = xs.length, mx = (n - 1) / 2, my = xs.reduce((a, b) => a + b, 0) / n; let sxy = 0, sxx = 0;
  xs.forEach((x, i) => { sxy += (i - mx) * (x - my); sxx += (i - mx) ** 2; });
  const k = sxx ? sxy / sxx : 0, res = xs.map((x, i) => x - (my + k * (i - mx)));
  return Math.sqrt(res.reduce((a, b) => a + b * b, 0) / n);
}

// singers: the range they sit in and the shape of their vowel
const SINGERS = { low: [43, 62], mid: [50, 69], high: [57, 79] };
const MAJOR = [0, 2, 4, 5, 7, 9, 11];

class Take {
  constructor(name, cls, secs) {
    this.name = name; this.cls = cls; this.r = rng(hash(name)); this.n = Math.round(secs * SR); this.secs = secs;
    this.voice = new Float32Array(this.n); this.bed = new Float32Array(this.n); this.room = new Float32Array(this.n);
    this.labels = []; this.expect = []; this.headphones = true; this.intro_end = undefined; this.unusable = false; this.tags = {};
    const r = this.r, kind = ['low', 'mid', 'high'][Math.floor(r() * 3)];
    this.singer = { kind, range: SINGERS[kind], f1: 450 + r() * 350, f2: 1000 + r() * 1200, tilt: 0.7 + r() * 0.5, breath: 0.02 + r() * 0.05, h1: 1, sub: 0 };
    this.key = 48 + Math.floor(r() * 12);
  }
  u(a, b) { return a + this.r() * (b - a); }
  pick(xs) { return xs[Math.floor(this.r() * xs.length)]; }
  // notes of the key inside the singer's range
  scale() { const [lo, hi] = this.singer.range, out = []; for (let m = lo; m <= hi; m++) if (MAJOR.includes((((m - this.key) % 12) + 12) % 12)) out.push(m); return out; }
  // a melody: a walk through the scale, steps of up to two scale degrees
  melody(t, count, durs, gaps) {
    const sc = this.scale(); let k = Math.floor(sc.length * this.u(0.3, 0.7)); const out = [];
    for (let i = 0; i < count; i++) {
      k = Math.max(0, Math.min(sc.length - 1, k + Math.round(this.u(-2.4, 2.4))));
      const dur = Array.isArray(durs) ? this.u(durs[0], durs[1]) : durs(i);
      out.push({ t0: t, dur, midi: sc[k] }); t += dur + this.u(gaps[0], gaps[1]);
    }
    return out;
  }

  // The pitch curve of one sung note, in cents from its written note, at t seconds into it.
  curve(s) {
    const r = this.r, d = s.dur;
    // a real voice never sits dead still: slow drift across the note and a little jitter
    const drift = s.drift ?? this.u(-8, 8), jit = [0, 1, 2].map(() => ({ a: this.u(0.6, 1.8), f: this.u(0.4, 3), p: this.u(0, TAU) }));
    const vib = s.vib && { ...s.vib, p: this.u(0, TAU), rj: this.u(0, TAU), ej: this.u(0, TAU) };
    let wob = null;
    // a wobble: the pitch swings back and forth by uneven amounts at uneven times (0.15-0.35 s apart), so it's
    // never a regular vibrato
    if (s.wobble) { const ts = [0], vs = [s.wobble * (2 * r() - 1) * 0.5]; let sg = r() < 0.5 ? 1 : -1; while (ts[ts.length - 1] < d + 0.4) { ts.push(ts[ts.length - 1] + this.u(0.15, 0.35)); vs.push((sg = -sg) * s.wobble * this.u(0.35, 1)); } wob = { ts, vs }; }
    return (t) => {
      let c = (s.off ?? 0) + drift * (t / d - 0.5);
      for (const j of jit) c += j.a * Math.sin(TAU * j.f * t + j.p);
      if (vib) {
        // vibrato starts a moment into the note and grows in; its rate and width drift a little, like a person's
        const on = smooth(Math.min(1, Math.max(0, (t - (vib.delay ?? 0)) / 0.25)));
        // the phase is the rate integrated: rate·(1 + 0.04·sin(wt + rj)) over time
        const w = TAU * 0.7, phase = TAU * vib.rate * (t - (0.04 / w) * (Math.cos(w * t + vib.rj) - Math.cos(vib.rj)));
        const ext = vib.extent * (1 + 0.1 * Math.sin(TAU * 0.5 * t + vib.ej));
        c += on * ext / 2 * Math.sin(phase + vib.p);
      }
      if (wob) { let i = 0; while (wob.ts[i + 1] <= t) i++; const f = smooth((t - wob.ts[i]) / (wob.ts[i + 1] - wob.ts[i])); c += wob.vs[i] + (wob.vs[i + 1] - wob.vs[i]) * f; }
      if (s.scoop && t < s.scoop.ms / 1000) c += s.scoop.from * (1 - smooth(t / (s.scoop.ms / 1000)));
      if (s.approach && t < s.approach.ms / 1000) c += s.approach.from * (1 - t / (s.approach.ms / 1000));
      if (s.fall && t > d - s.fall.ms / 1000) c += s.fall.to * smooth((t - (d - s.fall.ms / 1000)) / (s.fall.ms / 1000));
      return c;
    };
  }

  // Sing one note into the voice track and label it.
  sing(s, into = 'voice') {
    // a wobble has to really wobble (aiming for 22+ cents of wander once the drift is out); the label says what it got
    let cv = this.curve(s);
    for (let k = 0; s.wobble && k < 40 && wanderOf(cv, s.dur) < 22; k++) cv = this.curve(s);
    const sg = { ...this.singer, ...(s.voice || {}) }, r = this.r;
    const i0 = Math.round(s.t0 * SR), n = Math.round(s.dur * SR), att = this.u(0.03, 0.06) * SR, rel = this.u(0.05, 0.09) * SR;
    const shim = [this.u(0, TAU), this.u(1, 4)], amp = s.amp ?? 1;
    let ph = 0, prev = 0, gains = [], H = 1;
    for (let k = 0; k < n && i0 + k < this.n; k++) {
      const t = k / SR, f = hz(s.midi * 100 + cv(t));
      if (k % 32 === 0) {
        // harmonic gains for this block: a falling slope, lifted near the two formants
        H = Math.max(1, Math.min(40, Math.floor(7200 / f))); gains = [0];
        for (let h = 1; h <= H; h++) { const fh = h * f, res = (F, bw) => 1 / (1 + ((fh - F) / bw) ** 2); gains.push((1 / h ** sg.tilt) * (0.35 + 2.2 * res(sg.f1, 110) + 1.4 * res(sg.f2, 160))); }
        gains[1] *= sg.h1; let g = 0; for (let h = 1; h <= H; h++) g += gains[h]; for (let h = 1; h <= H; h++) gains[h] /= g;
      }
      ph += TAU * f / SR; if (ph > TAU * 2) ph -= TAU * 2; // kept within two cycles so the half-rate (sub) phase stays continuous
      // all harmonics by recurrence: sin((h+1)x) = 2cos(x)sin(hx) - sin((h-1)x)
      const c2 = 2 * Math.cos(ph); let s0 = 0, s1 = Math.sin(ph), v = 0;
      for (let h = 1; h <= H; h++) { v += gains[h] * s1; const s2 = c2 * s1 - s0; s0 = s1; s1 = s2; }
      if (sg.sub) v *= 1 + sg.sub * Math.cos(ph / 2); // every other cycle louder: a pull toward half the pitch
      const nz = 2 * r() - 1, breath = (nz - prev) * sg.breath * 3; prev = nz;
      const env = Math.min(1, k / att, (n - k) / rel) * (1 + 0.06 * Math.sin(TAU * shim[1] * t + shim[0]));
      this[into][i0 + k] += amp * env * (v + breath);
    }
    if (into !== 'voice') return null;
    // the label: the centre the way the extractor measures it, and what kind of note this is
    const P = 0.016, xs = [];
    for (let t = 0; t + P <= s.dur; t += P) if (t >= 0.12 && t + P <= s.dur - 0.06) xs.push(cv(t));
    const trim = Math.floor(xs.length * 0.2), mid = xs.length >= 3 ? xs.slice(trim, xs.length - trim) : [cv(s.dur / 2)];
    const cents = median(mid);
    // labelled against the nearest note, as a listener (and the extractor) would hear it
    const abs = s.midi * 100 + cents, near = Math.round(abs / 100);
    const lab = { t0: s.t0, t1: s.t0 + s.dur, midi: near, cents: Math.round((abs - near * 100) * 10) / 10, note: nameOf(abs),
      vib: s.vib ? { rate: s.vib.rate, extent: s.vib.extent } : null, wobble: !!s.wobble && wanderOf(cv, s.dur) >= 20, wander: Math.round(wanderOf(cv, s.dur) * 10) / 10, scoop: s.scoop ? (s.scoop.from < 0 ? 'up' : 'down') : null, center: s.center ?? !s.wobble };
    this.labels.push(lab);
    return lab;
  }
  phrase(notes, f = () => ({})) { return notes.map((nt, i) => this.sing({ ...nt, ...f(nt, i) })); }

  // a speaker playing the song: bass line, chord pads, kick and hats; the chorus (from `chorusAt`) is louder
  backing(o = {}) {
    const r = this.r, bpm = this.u(84, 128), beat = 60 / bpm, bar = beat * 4, prog = this.pick([[0, 5, 3, 4], [0, 4, 5, 3], [0, 3, 4, 4], [5, 3, 0, 4]]);
    const chorusAt = o.chorusAt ?? Infinity, lift = dbAmp(o.chorusDb ?? 4);
    const deg = (d) => MAJOR[d % 7] + 12 * Math.floor(d / 7);
    for (let i = 0, t = 0; t < this.secs; i++, t += bar) {
      const root = this.key + deg(prog[i % prog.length]) - (this.key >= 54 ? 12 : 0), g = t >= chorusAt ? lift : 1;
      // pads: a triad in the singer's middle, harmonic-rich like a synth or an organ
      for (const iv of [0, deg(prog[i % prog.length] + 2) - deg(prog[i % prog.length]), deg(prog[i % prog.length] + 4) - deg(prog[i % prog.length])]) this.synth(this.bed, t, bar, (root + iv + 12) * 100, 0.16 * g, 6, 0.4);
      // bass: the root two octaves down, a note per beat
      for (let b = 0; b < 4; b++) this.synth(this.bed, t + b * beat, beat * 0.9, (root - 12) * 100, 0.32 * g, 3, 0.05, true);
      for (let b = 0; b < 4; b++) { this.kick(t + b * beat, 0.5 * g); this.hat(t + (b + 0.5) * beat, 0.06 * g); }
      // a guide melody (many karaoke tracks have one): a pitched lead line, the nearest thing to a voice a speaker plays
      if (o.lead) for (let b = 0; b < 4; b++) { const m = root + 12 + this.pick([0, 2, 4, 7, 9, 12]); this.synth(this.bed, t + b * beat, beat * 0.85, m * 100, 0.12 * g, 5, 0.02); }
    }
    // the artist singing on the original recording (a YouTube original, not a karaoke track): a real voice through the
    // speaker, on top of the mix as pop vocals are, with its own vibrato, in the same key, louder in the chorus. The hardest thing to tell from you.
    if (o.artist) {
      const keep = this.singer; this.singer = { ...keep, f1: this.u(450, 800), f2: this.u(1000, 2200), range: this.pick(Object.values(SINGERS)) };
      for (const nt of o.artistNotes || this.melody(o.artistFrom ?? 0.3, 40, [0.3, 1.2], [0.05, 0.4])) if (nt.t0 + nt.dur < this.secs)
        this.sing({ ...nt, off: this.u(-10, 10), amp: 0.9 * (nt.t0 >= chorusAt ? lift : 1), vib: nt.dur > 0.9 && this.r() < 0.5 ? { rate: this.u(5, 6.5), extent: this.u(40, 90), delay: 0.2 } : null }, 'bed');
      this.singer = keep;
    }
  }
  synth(buf, at, dur, cents, amp, H, att, pluck = false) {
    const i0 = Math.round(at * SR), n = Math.round(dur * SR), f = hz(cents), a = att * SR;
    for (let k = 0; k < n && i0 + k < this.n; k++) {
      let v = 0; for (let h = 1; h <= H; h++) v += Math.sin(TAU * h * f * k / SR) / h;
      const env = Math.min(1, k / Math.max(1, a), (n - k) / (0.03 * SR)) * (pluck ? Math.exp(-k / SR * 2.5) : 1);
      buf[i0 + k] += amp * env * v;
    }
  }
  kick(at, amp) { const i0 = Math.round(at * SR); let ph = 0; for (let k = 0; k < 0.15 * SR && i0 + k < this.n; k++) { ph += TAU * (45 + 70 * Math.exp(-k / SR * 30)) / SR; this.bed[i0 + k] += amp * Math.exp(-k / SR * 22) * Math.sin(ph); } }
  hat(at, amp) { const i0 = Math.round(at * SR); let p = 0; for (let k = 0; k < 0.04 * SR && i0 + k < this.n; k++) { const z = 2 * this.r() - 1; this.bed[i0 + k] += amp * Math.exp(-k / SR * 90) * (z - p); p = z; } }
  // the room: pink-ish noise (a fan, traffic) and optionally mains hum
  noise(db, hum = 0) {
    let b0 = 0, b1 = 0, b2 = 0; const amp = dbAmp(db) * 3.5, hz0 = this.pick([50, 60]);
    for (let i = 0; i < this.n; i++) {
      const w = 2 * this.r() - 1; b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913;
      let v = amp * (b0 + b1 + b2 + w * 0.1848) * 0.25;
      if (hum) for (let h = 1; h <= 6; h++) v += dbAmp(hum) * Math.sin(TAU * h * hz0 * i / SR) / h;
      this.room[i] += v;
    }
  }

  // Mix: the voice at `voiceDb` (dBFS, while singing), the speaker `snr` dB under it, the room as rendered.
  mix({ voiceDb = -16, snr = null, bedDb = null } = {}) {
    const rms = (b, m) => { let s = 0, c = 0; for (let i = 0; i < b.length; i++) if (!m || m[i]) { s += b[i] * b[i]; c++; } return Math.sqrt(s / Math.max(1, c)); };
    const on = this.voice.map((v) => (Math.abs(v) > 1e-4 ? 1 : 0)), any = on.some(Boolean);
    const vg = any ? dbAmp(voiceDb) / Math.max(1e-9, rms(this.voice, on)) : 0, bedRms = rms(this.bed);
    const bg = bedRms > 0 ? (snr != null && any ? dbAmp(voiceDb - snr) : dbAmp(bedDb ?? -24)) / bedRms : 0;
    const r = rng(hash(this.name + '#dither')), x = new Float32Array(this.n);
    let peak = 0;
    for (let i = 0; i < this.n; i++) { x[i] = this.voice[i] * vg + this.bed[i] * bg + this.room[i] + dbAmp(-84) * (2 * r() - 1); peak = Math.max(peak, Math.abs(x[i])); }
    // a loud speaker would clip the mic: turn the whole take down instead (a phone's input level does the same)
    if (peak > 0.9) for (let i = 0; i < this.n; i++) x[i] *= 0.9 / peak;
    this.x = x; this.voice = this.bed = this.room = null; this.r = null;
    return this;
  }
  out() { const { name, cls, x, labels, expect, headphones, intro_end, unusable, tags } = this; return { name, cls, sr: SR, x, labels, expect, headphones, intro_end, unusable, tags }; }
}

// what a clean, unshowy note looks like: maybe a small approach from just below, maybe a little fall at a phrase end
function plain(T, nt, i, last) {
  const o = {};
  if (T.r() < 0.4) o.approach = { from: -T.u(25, 70), ms: T.u(40, 90) };
  if (last && T.r() < 0.4) o.fall = { to: -T.u(80, 200), ms: T.u(90, 160) };
  return o;
}
const longNote = (T, at, dur) => { const sc = T.scale(); return { t0: at, dur, midi: sc[Math.floor(sc.length * T.u(0.25, 0.75))] }; };

// ---- the 9 classes ----
const CLASSES = {
  // 1. good takes: in tune, steady, expressive (approaches, falls, vibrato on some long notes). Nothing flat or sharp.
  good(T, i) {
    T.noise(T.u(-70, -58));
    const kind = i % 4;
    if (kind === 0) { // a held note, dead centre
      const L = T.sing({ ...longNote(T, 0.5, T.u(2.0, 3.2)), off: T.u(-6, 6) });
      T.phrase(T.melody(L.t1 + T.u(0.2, 0.4), 3, [0.35, 0.8], [0.03, 0.2]), (nt, k) => ({ off: T.u(-10, 10), ...plain(T, nt, k, k === 2) }));
      T.expect.push(['win_stable_sustain']);
    } else if (kind === 1) { // a busy melody of short notes
      T.phrase(T.melody(0.4, 10, [0.25, 0.7], [0.02, 0.25]), (nt, k) => ({ off: T.u(-12, 12), ...plain(T, nt, k, k % 4 === 3) }));
    } else if (kind === 2) { // a melody that ends on a long note with vibrato
      const m = T.phrase(T.melody(0.4, 5, [0.3, 0.8], [0.03, 0.2]), (nt, k) => ({ off: T.u(-10, 10), ...plain(T, nt, k, false) }));
      T.sing({ ...longNote(T, m[m.length - 1].t1 + 0.15, T.u(1.8, 2.6)), off: T.u(-6, 6), vib: { rate: T.u(4.8, 6.5), extent: T.u(50, 120), delay: T.u(0.2, 0.5) } });
      T.expect.push(['win_vibrato']);
    } else { // two medium sustains, each a little off but well inside 25 cents
      T.phrase(T.melody(0.4, 4, [0.9, 1.4], [0.1, 0.3]), (nt, k) => ({ off: T.pick([-1, 1]) * T.u(8, 16), ...plain(T, nt, k, k === 3) }));
    }
  },
  // 2. flat or sharp held notes: clearly (32-46 cents), subtly (28-33, past the threshold by more than the measuring error) and nearly (12-16, which must not be flagged)
  offpitch(T, i) {
    T.noise(T.u(-70, -58));
    const sign = i % 2 ? 1 : -1, kind = i % 5;
    const amt = kind < 2 ? T.u(32, 46) : kind < 4 ? T.u(28, 33) : T.u(12, 16);
    if (kind === 3) { // the same note, short, three or four times, each off the same way
      const sc = T.scale(), m = sc[Math.floor(sc.length / 2)], k = 3 + (i % 2); let t = 0.4;
      for (let j = 0; j < k; j++) { T.sing({ t0: t, dur: T.u(0.55, 0.9), midi: m, off: sign * T.u(amt - 1.5, amt + 1.5) }); t = T.labels[T.labels.length - 1].t1 + 0.15; const o = T.melody(t, 1, [0.3, 0.5], [0.1, 0.2])[0]; if (o.midi !== m) { T.sing({ ...o, off: T.u(-8, 8) }); t = o.t0 + o.dur + 0.15; } }
    } else {
      const m = T.phrase(T.melody(0.4, 3, [0.35, 0.7], [0.05, 0.2]), (nt, k) => ({ off: T.u(-8, 8), ...plain(T, nt, k, false) }));
      T.sing({ ...longNote(T, m[m.length - 1].t1 + 0.2, T.u(1.7, 3.0)), off: sign * amt });
    }
    if (kind < 4) T.expect.push([sign < 0 ? 'flat_sustain' : 'sharp_sustain', sign < 0 ? 'flat_tendency' : 'sharp_tendency']);
    T.tags.amount = kind < 2 ? 'clear' : kind < 4 ? 'subtle' : 'near';
  },
  // 3. scoops: up into notes from 130-280 cents below (or down from above), against clean attacks
  scoop(T, i) {
    T.noise(T.u(-70, -58));
    const kind = i % 3, notes = T.melody(0.4, 6, [0.6, 1.1], [0.1, 0.3]);
    const k = kind === 2 ? 0 : 3 + (i % 3); // how many of the 6 notes scoop
    const which = new Set(); while (which.size < k) which.add(Math.floor(T.r() * notes.length));
    T.phrase(notes, (nt, j) => which.has(j) ? { off: T.u(-8, 8), scoop: { from: (kind === 1 ? 1 : -1) * T.u(130, 280), ms: T.u(140, 260) } } : { off: T.u(-8, 8), ...plain(T, nt, j, false) });
    if (k) T.expect.push(['scoop_onset']);
    T.tags.dir = kind === 0 ? 'up' : kind === 1 ? 'down' : 'clean';
  },
  // 4. unsteady held notes: an irregular wander of 40-60 cents either side (not a regular 4-8 Hz vibrato)
  unstable(T, i) {
    T.noise(T.u(-70, -58));
    // (a wander of up to 35-60 cents either side: past that it's a different note, not an unsteady one)
    if (i % 3 < 2) {
      T.phrase(T.melody(0.4, 3, [0.4, 0.7], [0.05, 0.2]), () => ({ off: T.u(-8, 8) }));
      T.sing({ ...longNote(T, T.labels[2].t1 + 0.2, T.u(1.8, 3.0)), wobble: T.u(40, 60) });
    } else T.phrase(T.melody(0.4, 4, [0.8, 1.2], [0.1, 0.3]), () => ({ wobble: T.u(40, 60) }));
    // expected only when the wobble really came out unsteady: one long one, or three short ones
    if (T.labels.some((l) => l.wobble && l.t1 - l.t0 >= 1.5) || T.labels.filter((l) => l.wobble).length >= 3) T.expect.push(['unstable_sustain']);
  },
  // 5. real vibrato: 4.5-7 Hz, 40-140 cents wide, coming in after the note starts. Praised, never called unsteady.
  vibrato(T, i) {
    T.noise(T.u(-70, -58));
    const m = T.phrase(T.melody(0.4, 2, [0.4, 0.7], [0.05, 0.2]), () => ({ off: T.u(-8, 8) }));
    T.sing({ ...longNote(T, m[1].t1 + 0.2, T.u(1.8, 3.2)), off: T.u(-8, 8), vib: { rate: T.u(4.5, 7), extent: T.u(40, 140), delay: T.u(0, 0.45) } });
    if (i % 2) T.sing({ ...longNote(T, T.labels[2].t1 + 0.2, T.u(1.4, 2)), off: T.u(-8, 8), vib: { rate: T.u(4.5, 7), extent: T.u(40, 140), delay: T.u(0.1, 0.4) } });
    T.expect.push(['win_vibrato']);
  },
  // 6. quiet, breathy singing in a room: the voice 30-40 dB down, lots of air in it
  quiet(T, i) {
    T.noise(T.u(-66, -58)); T.singer.breath = T.u(0.1, 0.25); T.singer.tilt += 0.3;
    T.phrase(T.melody(0.4, 3, [0.35, 0.7], [0.05, 0.2]), (nt, k) => ({ off: T.u(-8, 8), ...plain(T, nt, k, false) }));
    const flat = i % 2 === 0;
    T.sing({ ...longNote(T, T.labels[2].t1 + 0.2, T.u(1.8, 2.8)), off: flat ? -T.u(32, 46) : T.u(-6, 6) });
    T.expect.push(flat ? ['flat_sustain'] : ['win_stable_sustain']);
  },
  // 7. a speaker playing the song while you sing, the voice 20, 10 or 5 dB above it; and the song alone
  bleed(T, i) {
    T.headphones = false; T.noise(T.u(-68, -60));
    // (one take in six is the song alone; about a third have no intro to measure the speaker from; some have a guide
    // melody; a third have a soft intro and a full chorus 6-10 dB louder, so the chorus clears any margin measured on
    // the intro; half play the original artist's voice from the end of the intro on, and half of those have you
    // singing along with the artist, note for note, the way people do with a YouTube original)
    const alone = i % 6 === 5, snr = [20, 20, 10, 10, 5][i % 6], intro = T.r() < 0.65 ? T.u(2, 3) : 0, lead = T.r() < 0.4, big = T.r() < 0.35;
    const artist = T.r() < 0.5, unison = artist && !alone && T.r() < 0.5, flat = T.r() < 0.5;
    Object.assign(T.tags, { snr: alone ? 'alone' : snr, intro: !!intro, lead, big, artist, unison });
    if (intro) T.intro_end = intro;
    const start = (intro || 0.3) + 0.1;
    if (!alone) {
      T.phrase(T.melody(start, 2, [0.4, 0.7], [0.05, 0.2]), () => ({ off: T.u(-8, 8) }));
      T.sing({ ...longNote(T, T.labels[1].t1 + 0.2, T.u(2, 3)), off: flat ? -T.u(32, 42) : T.u(-6, 6) });
      T.phrase(T.melody(T.labels[2].t1 + 0.25, 3, [0.35, 0.7], [0.05, 0.2]), () => ({ off: T.u(-8, 8) }));
    }
    const along = unison ? T.labels.map((l) => ({ t0: l.t0 + T.u(-0.04, 0.04), dur: l.t1 - l.t0, midi: l.midi })) : null;
    T.backing({ chorusAt: big ? T.u(3, 4.5) : T.u(4, 6), chorusDb: big ? T.u(6, 10) : T.u(2, 6), lead, artist, artistFrom: start, artistNotes: along });
    if (alone) { T.unusable = true; return; }
    T.mixAt = { snr };
    if (snr >= 10) T.expect.push(flat ? ['flat_sustain'] : ['win_stable_sustain']);
  },
  // 8. octave traps: a weak fundamental under a strong second harmonic, every-other-cycle (half pitch) voices,
  //    and a low voice over a speaker whose bass sits an octave or two under it
  octave(T, i) {
    const kind = i % 3; T.noise(T.u(-70, -58));
    if (kind === 0) T.singer.h1 = T.u(0.05, 0.25);
    if (kind === 1) T.singer.sub = T.u(0.15, 0.4);
    if (kind === 2) { T.singer.range = SINGERS.low; T.headphones = false; T.backing({}); T.intro_end = T.u(2, 2.5); T.mixAt = { snr: 20 }; }
    const start = (T.intro_end || 0.3) + 0.1, flat = i % 2 === 1;
    T.phrase(T.melody(start, 3, [0.4, 0.8], [0.05, 0.2]), () => ({ off: T.u(-8, 8) }));
    T.sing({ ...longNote(T, T.labels[2].t1 + 0.2, T.u(1.8, 2.8)), off: flat ? -T.u(32, 46) : T.u(-6, 6) });
    T.expect.push(flat ? ['flat_sustain'] : ['win_stable_sustain']);
    T.tags.trap = ['weak_fundamental', 'half_pitch', 'bass_under'][kind];
  },
  // 9. unusable: nothing a coach could honestly say. Silence, a room, mains hum, singing buried under the speaker,
  //    and a few seconds of singing too short to judge.
  unusable(T, i) {
    T.unusable = true; const kind = i % 6; T.tags.what = ['silence', 'room', 'hum', 'buried', 'buried_no_intro', 'too_short'][kind];
    if (kind === 0) T.noise(-80);
    if (kind === 1) T.noise(T.u(-45, -32));
    if (kind === 2) T.noise(T.u(-60, -50), T.u(-42, -30));
    if (kind === 3 || kind === 4) {
      T.headphones = false; T.noise(-64); T.backing({ chorusAt: 4, chorusDb: 3 }); if (kind === 3) T.intro_end = 2;
      T.phrase(T.melody(2.2, 6, [0.4, 1.4], [0.05, 0.2]), () => ({ off: T.pick([-1, 1]) * T.u(30, 45) }));
      T.mixAt = { snr: T.u(-6, 0) };
    }
    if (kind === 5) { T.noise(-64); T.phrase(T.melody(0.5, 3, [0.4, 0.6], [0.05, 0.1]), () => ({ off: -T.u(30, 45) })); }
  },
};
// clips per class (about 300 in all) and their lengths
const PLAN = { good: [60, 7], offpitch: [40, 7], scoop: [30, 8], unstable: [30, 6], vibrato: [30, 8], quiet: [24, 6], bleed: [54, 10], octave: [30, 8], unusable: [30, 7] };
export const CLASS_NAMES = Object.keys(PLAN);

export function* suite(only = null) {
  for (const [cls, [count, secs]] of Object.entries(PLAN)) {
    if (only && !only.includes(cls)) continue;
    for (let i = 0; i < count; i++) {
      // (the song alone runs 20 s: long enough that the artist's voice could add up to the 3 s the coach needs)
      const T = new Take(`${cls}_${String(i + 1).padStart(2, '0')}`, cls, cls === 'bleed' && i % 6 === 5 ? 20 : secs);
      CLASSES[cls](T, i);
      T.mix(T.mixAt || {});
      yield T.out();
    }
  }
}

// node eval/suite.mjs <dir>: write the suite to listen to
if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = process.argv[2] || 'eval/out';
  mkdirSync(dir, { recursive: true });
  const meta = [];
  for (const c of suite()) {
    const pcm = new Int16Array(c.x.length); for (let i = 0; i < pcm.length; i++) pcm[i] = Math.round(c.x[i] * 32767);
    const h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.byteLength, 4); h.write('WAVE', 8); h.write('fmt ', 12);
    h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.byteLength, 40);
    writeFileSync(join(dir, c.name + '.wav'), Buffer.concat([h, Buffer.from(pcm.buffer)]));
    const { x, ...rest } = c; meta.push(rest);
  }
  writeFileSync(join(dir, 'labels.json'), JSON.stringify(meta, null, 1));
  console.log(`${meta.length} takes written to ${dir}`);
}
