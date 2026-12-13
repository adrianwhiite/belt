// Makes Belt's synthetic eval fixtures: short 16 kHz mono WAVs with a known answer, plus manifest.json
// describing what each one should produce. Deterministic (seeded noise), so running it again gives the same
// files. Run: node eval/make-fixtures.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SR = 16000, DIR = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
mkdirSync(DIR, { recursive: true });
const hz = (midi, cents = 0) => 440 * 2 ** ((midi - 69) / 12 + cents / 1200);
let seed = 12345;
const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
const db = (d) => 10 ** (d / 20);

// a tone that follows a pitch curve (cents from `midi`, sampled per sample), with smooth 30 ms edges.
// voice: harmonics falling off at 1/h below 4 kHz, like a sung vowel (a learned tracker like SwiftF0 is trained on
// voices and reads bare sines less surely); the song's bed stays plain sines.
function tone(buf, at, dur, midi, amp, centsAt = () => 0, voice = true) {
  let ph = 0; const i0 = Math.round(at * SR), n = Math.round(dur * SR), ramp = 0.03 * SR;
  const H = voice ? Math.max(1, Math.floor(4000 / hz(midi, 100))) : 1, norm = voice ? 1 / [...Array(H)].reduce((a, _, h) => a + 1 / (h + 1), 0) * 1.6 : 1;
  for (let k = 0; k < n && i0 + k < buf.length; k++) {
    ph += 2 * Math.PI * hz(midi, centsAt(k / SR)) / SR;
    const env = Math.min(1, k / ramp, (n - k) / ramp);
    let v = 0; for (let h = 1; h <= H; h++) v += Math.sin(h * ph) / h;
    buf[i0 + k] += amp * env * norm * v;
  }
}
const noise = (buf, amp) => { for (let i = 0; i < buf.length; i++) buf[i] += amp * rand(); };
// a stand-in for a song leaking through a speaker: a sustained chord with a little noise
function bed(buf, at, dur, amp) { for (const m of [48, 55, 60, 64]) tone(buf, at, dur, m, amp / 3, () => 0, false); const i0 = Math.round(at * SR); for (let k = 0; k < dur * SR && i0 + k < buf.length; k++) buf[i0 + k] += amp * 0.15 * rand(); }

function wav(name, buf) {
  const pcm = new Int16Array(buf.length);
  for (let i = 0; i < buf.length; i++) pcm[i] = Math.max(-32768, Math.min(32767, Math.round(buf[i] * 32767)));
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.byteLength, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 2, 28);
  h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.byteLength, 40);
  writeFileSync(join(DIR, name + '.wav'), Buffer.concat([h, Buffer.from(pcm.buffer)]));
}

const fixtures = [];
function add(name, secs, build, expect) { seed = 12345 + fixtures.length; const buf = new Float32Array(Math.round(secs * SR)); noise(buf, db(-80)); build(buf); wav(name, buf); fixtures.push({ name, file: name + '.wav', ...expect }); }

// clean held notes (3.5 s, past the 3 s of singing the coach needs before it says anything): within 5 cents
for (const [m, nm] of [[57, 'A3'], [64, 'E4'], [72, 'C5']])
  add(`sine_${nm}`, 4.5, (b) => tone(b, 0.5, 3.5, m, db(-12)), { kind: 'sine', headphones: true, midi: m, cents: 0, note: nm, expect: { win: 'win_stable_sustain' } });
// held notes off by a known amount
add('flat_E4_-30', 4.5, (b) => tone(b, 0.5, 3.5, 64, db(-12), () => -30), { kind: 'offset', headphones: true, midi: 64, cents: -30, note: 'E4', expect: { fix: 'flat_sustain', center_cents: -30 } });
add('sharp_C4_+35', 4.5, (b) => tone(b, 0.5, 3.5, 60, db(-12), () => 35), { kind: 'offset', headphones: true, midi: 60, cents: 35, note: 'C4', expect: { fix: 'sharp_sustain', center_cents: 35 } });
add('flat_A3_-15', 4.5, (b) => tone(b, 0.5, 3.5, 57, db(-12), () => -15), { kind: 'offset', headphones: true, midi: 57, cents: -15, note: 'A3', expect: { none: ['flat_sustain', 'sharp_sustain'] } });
// four notes, each sliding up into place from 180 cents below over 150 ms
add('scoops_x4', 5, (b) => { [60, 62, 64, 62].forEach((m, i) => tone(b, 0.4 + i * 1.1, 0.95, m, db(-12), (t) => (t < 0.15 ? -180 * (1 - t / 0.15) : 0))); },
  { kind: 'scoop', headphones: true, count: 4, start_cents: -180, glide_ms: 150, expect: { fix: 'scoop_onset' } });
// the same four notes, landing cleanly: no scoop
add('clean_onsets_x4', 5, (b) => { [60, 62, 64, 62].forEach((m, i) => tone(b, 0.4 + i * 1.1, 0.95, m, db(-12))); },
  { kind: 'scoop', headphones: true, count: 0, expect: { none: ['scoop_onset'] } });
// vibrato: 5.5 Hz, 80 cents peak to peak, praised and never flagged as unsteady
add('vibrato_G4_5.5hz', 4.5, (b) => tone(b, 0.5, 3.5, 67, db(-12), (t) => 40 * Math.sin(2 * Math.PI * 5.5 * t)),
  { kind: 'vibrato', headphones: true, rate_hz: 5.5, extent_cents: 80, expect: { win: 'win_vibrato', none: ['unstable_sustain'] } });
// unsteady: an irregular wander of up to ±60 cents
add('unstable_D4', 4.5, (b) => {
  const pts = Array.from({ length: 12 }, () => 60 * rand());
  tone(b, 0.5, 3.5, 62, db(-12), (t) => { const x = t / 3.5 * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(x)), f = x - i, s = f * f * (3 - 2 * f); return pts[i] + (pts[i + 1] - pts[i]) * s; });
}, { kind: 'unstable', headphones: true, expect: { fix: 'unstable_sustain', none: ['win_vibrato', 'win_stable_sustain'] } });
// nothing sung: near silence
add('silence', 4, (b) => noise(b, db(-60)), { kind: 'abstain', headphones: true, expect: { abstain: true } });
// a speaker leaking the song, and singing that's barely above it (2 dB): Belt stays quiet
add('bleed_low_snr', 6, (b) => { bed(b, 0, 6, db(-18)); tone(b, 2, 3.5, 64, db(-19), () => -35); },
  { kind: 'abstain', headphones: false, intro_end: 2, expect: { abstain: true, none: ['flat_sustain', 'sharp_sustain', 'unstable_sustain', 'win_stable_sustain'] } });
// the same speaker, but the singing is well above it (about 20 dB): Belt can measure
add('bleed_high_snr', 6, (b) => { bed(b, 0, 6, db(-36)); tone(b, 2, 3.5, 64, db(-12), () => -35); },
  { kind: 'offset', headphones: false, intro_end: 2, midi: 64, cents: -35, note: 'E4', expect: { fix: 'flat_sustain', center_cents: -35 } });

writeFileSync(join(DIR, 'manifest.json'), JSON.stringify({ sample_rate: SR, generated_by: 'eval/make-fixtures.mjs', fixtures }, null, 2) + '\n');
console.log(`${fixtures.length} fixtures written to eval/fixtures`);
