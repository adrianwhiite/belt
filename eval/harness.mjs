// The eval harness: runs a fixture through the same code the app runs (resampler, streaming pitch frames,
// feature extractor, schema check) and hands back what came out. The pitch model is pluggable: the YIN
// stand-in by default, SwiftF0 once its runtime is vendored (eval/test picks it up when it's there).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PitchStream, Resampler, findingsFor, yinInfer, centsOf, CONFIG } from '../js/coach/index.js';

export const DIR = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
export const manifest = JSON.parse(readFileSync(join(DIR, 'manifest.json'), 'utf8'));
export const fixture = (name) => manifest.fixtures.find((f) => f.name === name);

export function readWav(path) {
  const b = readFileSync(path), sr = b.readUInt32LE(24), n = b.readUInt32LE(40) / 2, x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = b.readInt16LE(44 + i * 2) / 32768;
  return { sr, x };
}

// stream the audio in 128-sample blocks (an AudioWorklet's block size), the way the app does
export async function framesOf(x, sr, infer = yinInfer, block = 128) {
  const rs = new Resampler(sr), ps = new PitchStream(infer, -rs.delay), log = { t: [], f0: [], c: [], db: [], tracker: 'yin' };
  const add = (b) => { for (const k of ['t', 'f0', 'c', 'db']) log[k].push(...b[k]); };
  let pend = [];
  for (let i = 0; i < x.length; i += block) {
    pend.push(rs.push(x.subarray(i, i + block)));
    if (pend.length >= 20) { const a = Float32Array.from(pend.flatMap((p) => [...p])); pend = []; add(await ps.push(a)); }
  }
  if (pend.length) add(await ps.push(Float32Array.from(pend.flatMap((p) => [...p]))));
  add(await ps.flush());
  return log;
}

export async function runFixture(f, infer) {
  const { sr, x } = readWav(join(DIR, f.file)), frames = await framesOf(x, sr, infer);
  const r = findingsFor({ frames, takeId: 'tk_' + f.name, song: { id: 'fixture' }, headphones: f.headphones, introEnd: f.intro_end });
  return { frames, ...r };
}

// the median pitch of a fixture's held note, in cents from its target, over the confident frames in its middle
export function heldCents(frames, f, from = 1.0, to = 3.0) {
  const xs = [];
  for (let i = 0; i < frames.t.length; i++) if (frames.t[i] >= from && frames.t[i] <= to && frames.c[i] >= CONFIG.voicing.confidence && frames.f0[i] > 0) xs.push(centsOf(frames.f0[i]) - f.midi * 100);
  xs.sort((a, b) => a - b);
  return xs.length ? xs[xs.length >> 1] : NaN;
}
