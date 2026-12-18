// Belt's pitch worker: mic audio in (from the capture worklet), SwiftF0 frames out, off the main thread so the
// live pitch dot and the music never stutter. The frames it keeps are the source of truth for the score and
// the findings after the song; nothing leaves the phone.
// It runs SwiftF0 (vendor/swift-f0/model.onnx) on onnxruntime-web when that's there, and falls back to the
// YIN stand-in (same frames, marked tracker: 'yin') when it isn't, so a take is never lost to a missing model.
// Messages in: init {urls}, port {port}, start {rate, live}, finish, batch {audio, rate, t0}. Out: ready, frames, error, and live {t, f0, c, db} (new frames as they come, only when start asked for live).
let C = null, infer = null, tracker = 'yin', rate = 48000, rs = null, ps = null, expect = null, log = null, pend = [], pendN = 0, q = Promise.resolve();
let ring = null, head = null, ringRead = 0, ringT = null, poll = 0, live = false;
const PUSH_S = 1; // run the model on about a second of new audio at a time
const LIVE_S = 0.15; // the Fix this drill wants frames while the singer is still holding the note: smaller bites

async function setup(urls) {
  C = await import(urls.coach);
  infer = C.yinInfer; tracker = 'yin';
  let ms = null;
  if (urls.ort && urls.model) {
    try {
      const t0 = performance.now();
      const ort = await import(urls.ort);
      ort.env.wasm.numThreads = 1; // threads need cross-origin isolation, which letsbelt.com can't have
      if (urls.wasm) ort.env.wasm.wasmPaths = urls.wasm;
      const sess = await ort.InferenceSession.create(urls.model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
      const fmin = new ort.Tensor('float32', new Float32Array([C.FMIN ?? 46.875]), []), fmax = new ort.Tensor('float32', new Float32Array([C.FMAX ?? 2093.75]), []);
      infer = async (audio) => {
        const r = await sess.run({ audio: new ort.Tensor('float32', audio, [1, audio.length]), fmin, fmax });
        return { pitch: r.pitch.data, confidence: r.confidence.data };
      };
      const t1 = performance.now();
      await infer(new Float32Array(C.HOP * 32)); // warm up before the first song needs it
      ms = { load: Math.round(t1 - t0), warm: Math.round(performance.now() - t1) }; // how long a phone waits for SwiftF0
      tracker = 'swiftf0';
    } catch (e) { infer = C.yinInfer; tracker = 'yin'; postMessage({ type: 'note', text: 'SwiftF0 unavailable, using YIN: ' + (e && e.message || e) }); }
  }
  postMessage({ type: 'ready', tracker, ms });
}

const addFrames = (b) => { for (const k of ['t', 'f0', 'c', 'db']) for (const v of b[k]) log[k].push(v); };
async function drainPend(final) {
  if (pendN && ps) { const a = new Float32Array(pendN); let o = 0; for (const p of pend) { a.set(p, o); o += p.length; } pend = []; pendN = 0; const b = await ps.push(a); addFrames(b); if (live && b.t.length) postMessage({ type: 'live', ...b }); }
  if (final && ps) { const b = await ps.flush(); addFrames(b); if (live && b.t.length) postMessage({ type: 'live', ...b }); ps = null; }
}
// a batch of mic audio at the context's rate, and the audio clock time of its first sample
function audioIn(t, data) {
  q = q.then(async () => {
    if (!log) return;
    // a gap (the phone dropped audio, or the take was paused): close the run of frames and start a new one there
    if (ps && expect != null && Math.abs(t - expect) > 0.02) await drainPend(true);
    if (!ps) { rs = new C.Resampler(rate); ps = new C.PitchStream(infer, t - rs.delay); }
    expect = t + data.length / rate;
    const y = rs.push(data); pend.push(y); pendN += y.length;
    if (pendN >= C.SR * (live ? LIVE_S : PUSH_S)) await drainPend(false);
  }).catch((e) => postMessage({ type: 'error', text: String(e && e.message || e) }));
}
function readRing() {
  if (!ring || ringT == null) return;
  const w = Atomics.load(head, 0), n = w - ringRead;
  if (n <= 0) return;
  const take = Math.min(n, ring.length), out = new Float32Array(take), start = w - take;
  for (let i = 0; i < take; i++) out[i] = ring[(start + i) % ring.length];
  const t = ringT + start / rate; ringRead = w;
  audioIn(t, out);
}

onmessage = (e) => {
  const m = e.data;
  if (m.type === 'init') { q = q.then(() => setup(m.urls)).catch((err) => postMessage({ type: 'error', text: String(err) })); if (m.sab) { ring = new Float32Array(m.sab, 16); head = new Int32Array(m.sab, 0, 4); } }
  else if (m.type === 'port') m.port.onmessage = (ev) => { const d = ev.data; if (d.type === 'audio') audioIn(d.t, d.data); else if (d.type === 'ring-start') { ringT = d.t; ringRead = 0; } };
  else if (m.type === 'start') {
    q = q.then(() => { rate = m.rate; live = !!m.live; log = { t: [], f0: [], c: [], db: [], tracker }; ps = null; expect = null; pend = []; pendN = 0; ringT = null; ringRead = 0; });
    if (ring && !poll) poll = setInterval(readRing, 100);
  }
  else if (m.type === 'finish') {
    readRing();
    q = q.then(async () => { await drainPend(true); const out = log; log = null; postMessage({ type: 'frames', id: m.id, log: out }); })
      .catch((err) => postMessage({ type: 'frames', id: m.id, log: null, error: String(err) }));
  }
  else if (m.type === 'batch') { // a whole take at once (your own songs on a speaker: the music-subtracted voice)
    q = q.then(async () => {
      const r = new C.Resampler(m.rate), a = r.push(m.audio), tail = r.push(new Float32Array(Math.ceil(r.delay * m.rate) + 64));
      const all = new Float32Array(a.length + tail.length); all.set(a); all.set(tail, a.length);
      const b = await C.detectAll(infer, all, (m.t0 || 0) - r.delay);
      postMessage({ type: 'frames', id: m.id, log: { ...b, tracker } });
    }).catch((err) => postMessage({ type: 'frames', id: m.id, log: null, error: String(err) }));
  }
};
