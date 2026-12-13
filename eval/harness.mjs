// The eval harness: runs a fixture through the same code the app runs (resampler, streaming pitch frames,
// feature extractor, schema check) and hands back what came out. The pitch model is pluggable: the YIN
// stand-in, or SwiftF0 on the same vendored onnxruntime-web build the app's pitch worker loads.
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PitchStream, Resampler, findingsFor, yinInfer, centsOf, CONFIG, HOP, FMIN, FMAX } from '../js/coach/index.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ORT_DIR = join(ROOT, 'vendor/onnxruntime-web/'), MODEL = join(ROOT, 'vendor/swift-f0/model.onnx');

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
  const rs = new Resampler(sr), ps = new PitchStream(infer, -rs.delay), log = { t: [], f0: [], c: [], db: [], tracker: infer.tracker || 'yin' };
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

// SwiftF0 as an infer, set up the way js/pitch-worker.js does it (one thread, scalar fmin/fmax, a warm-up run).
// null when the runtime or the model isn't in vendor/. infer.ms says how long the load and the warm-up took.
let swift = null;
export function swiftF0Infer() {
  if (swift) return swift;
  if (!existsSync(join(ORT_DIR, 'ort.wasm.min.mjs')) || !existsSync(MODEL)) return (swift = Promise.resolve(null));
  return (swift = (async () => {
    const t0 = performance.now(), ort = await import(join(ORT_DIR, 'ort.wasm.min.mjs'));
    ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = ORT_DIR;
    const sess = await ort.InferenceSession.create(readFileSync(MODEL), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    const fmin = new ort.Tensor('float32', new Float32Array([FMIN]), []), fmax = new ort.Tensor('float32', new Float32Array([FMAX]), []);
    const infer = async (audio) => {
      const r = await sess.run({ audio: new ort.Tensor('float32', audio, [1, audio.length]), fmin, fmax });
      return { pitch: r.pitch.data, confidence: r.confidence.data };
    };
    const t1 = performance.now();
    await infer(new Float32Array(HOP * 32));
    infer.tracker = 'swiftf0'; infer.ms = { load: Math.round(t1 - t0), warm: Math.round(performance.now() - t1) };
    return infer;
  })());
}
// the trackers to test: YIN always, SwiftF0 when it's vendored
export async function trackers() {
  const s = await swiftF0Infer();
  return [['yin', yinInfer], ...(s ? [['swiftf0', s]] : [])];
}
