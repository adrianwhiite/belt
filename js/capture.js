// The main thread's side of Belt's pitch capture: puts the capture tap on the mic, keeps one pitch worker for the
// page, and hands back the frame log at the end of the song. The live pitch dot, the monitor and the take
// recording in audio.js are untouched; this runs beside them. Everything stays on the phone.
const url = (p) => { try { return import.meta.resolve(p); } catch (e) { return new URL(p, location.origin).href; } };
const W = { worker: null, ready: null, tracker: 'yin', node: null, sink: null, src: null, sab: null, id: 0, wait: new Map(), on: false };

function worker() {
  if (W.worker || typeof Worker === 'undefined') return W.worker;
  try {
    W.worker = new Worker(url('/js/pitch-worker.js'), { type: 'module' });
    // shared memory only where the page is cross-origin isolated (not letsbelt.com: the YouTube player needs it off)
    if (self.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined') W.sab = new SharedArrayBuffer(16 + 4 * (1 << 18));
    W.ready = new Promise((res) => {
      W.worker.onmessage = (e) => {
        const m = e.data;
        if (m.type === 'ready') { W.tracker = m.tracker; W.ms = m.ms; res(m.tracker); }
        else if (m.type === 'frames') { const f = W.wait.get(m.id); if (f) { W.wait.delete(m.id); f(m.log); } }
        else if (m.type === 'live') { if (W.live) W.live(m); }
        else if (m.type === 'note' || m.type === 'error') console.warn('belt pitch:', m.text);
      };
      setTimeout(() => res(W.tracker), 8000);
    });
    // SwiftF0 runs on onnxruntime-web when it's vendored; without it the worker uses its YIN stand-in
    W.worker.postMessage({ type: 'init', sab: W.sab, urls: { coach: url('/js/coach/index.js'), ort: ORT ? url(ORT.js) : null, wasm: ORT ? new URL(ORT.dir, location.origin).href : null, model: new URL('/vendor/swift-f0/model.onnx', location.origin).href } });
  } catch (e) { console.warn('belt pitch: no worker', e); W.worker = null; }
  return W.worker;
}
// where onnxruntime-web is vendored (vendor/onnxruntime-web/README.md)
const ORT = { js: '/vendor/onnxruntime-web/ort.wasm.min.mjs', dir: '/vendor/onnxruntime-web/' };

// Put the tap on the mic source. Called from getMic each time the mic opens.
export async function attachCapture(ctx, src) {
  if (!worker() || !ctx.audioWorklet || typeof AudioWorkletNode === 'undefined') return false;
  try {
    if (!ctx._beltCapture) ctx._beltCapture = ctx.audioWorklet.addModule(url('/js/capture-worklet.js'));
    await ctx._beltCapture;
    detachCapture(true);
    const node = new AudioWorkletNode(ctx, 'belt-capture', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], processorOptions: { sab: W.sab } });
    const ch = new MessageChannel();
    node.port.postMessage({ type: 'port', port: ch.port1 }, [ch.port1]);
    W.worker.postMessage({ type: 'port', port: ch.port2 }, [ch.port2]);
    const sink = ctx.createGain(); sink.gain.value = 0; // a silent pull, like the recorder's
    src.connect(node); node.connect(sink); sink.connect(ctx.destination);
    W.node = node; W.sink = sink; W.src = src; W.rate = ctx.sampleRate;
    if (W.on) node.port.postMessage({ type: 'run', on: true });
    return true;
  } catch (e) { console.warn('belt pitch: no capture', e); return false; }
}
// stop the tap (on: false when the mic is let go; a re-opened mic keeps the take going)
export function detachCapture(keepOn = false) {
  if (!keepOn) W.on = false;
  if (!W.node) return;
  try { W.node.port.postMessage({ type: 'run', on: false }); } catch (e) {}
  for (const n of [W.node, W.sink]) try { n.disconnect(); } catch (e) {}
  try { W.src && W.src.disconnect(W.node); } catch (e) {}
  W.node = W.sink = W.src = null;
}
// A take starts: the worker starts a fresh frame log.
// live: also hand frames to captureLive's callback as they arrive (the Fix this drill), a few times a second
export function captureStart(rate, live = false) {
  if (!W.worker) return false;
  W.on = true; W.started = true; W.worker.postMessage({ type: 'start', rate: rate || W.rate || 48000, live: !!live });
  if (W.node) W.node.port.postMessage({ type: 'run', on: true });
  return true;
}
const ask = (msg, ms) => new Promise((res) => {
  if (!W.worker) return res(null);
  const id = ++W.id, timer = setTimeout(() => { W.wait.delete(id); res(null); }, ms);
  W.wait.set(id, (log) => { clearTimeout(timer); res(log); });
  W.worker.postMessage({ ...msg, id }, msg.audio ? [msg.audio.buffer] : []);
});
// The take ends: the frame log (times on the audio clock), or null if the worker can't answer in time.
export function captureFinish(ms = 4000) {
  if (!W.started) return Promise.resolve(null);
  W.on = false; W.started = false; if (W.node) W.node.port.postMessage({ type: 'run', on: false });
  return ask({ type: 'finish' }, ms);
}
// A whole recording at once (your own songs on a speaker: run on the voice after the music is taken out).
export async function captureBatch(audio, rate, t0 = 0, ms) {
  if (!worker()) return null;
  await W.ready;
  return ask({ type: 'batch', audio: audio.slice(), rate, t0 }, ms ?? Math.max(6000, audio.length / rate * 400));
}
// fn({t, f0, c, db}) for each batch of new frames, or null to stop listening
export const captureLive = (fn) => { W.live = fn || null; };
export const captureTracker = () => W.tracker;
export const captureLoadMs = () => W.ms || null; // SwiftF0's load and warm-up time on this device
export const captureReady = () => (worker(), W.ready);

// Frames on the scorers' grid: the scorers count frames, so the coach's 16 ms frames are put on the same step the
// old detector used (median pitch of the frames in each step, voiced when most of them are). mapT turns a frame's
// time into the scorer's time; frames it maps to null are dropped. keep(t) can mask out times (the speaker gate).
export function onGrid(log, step, mapT = (t) => t, keep = null, conf = 0.5) {
  if (!log || !log.t.length) return [];
  const pts = [];
  for (let i = 0; i < log.t.length; i++) {
    const t = mapT(log.t[i]); if (t == null) continue;
    const v = log.c[i] >= conf && log.f0[i] > 0 && (!keep || keep(t));
    pts.push([t, v ? 69 + 12 * Math.log2(log.f0[i] / 440) : null]);
  }
  pts.sort((a, b) => a[0] - b[0]);
  const out = [], t0 = Math.floor(pts[0][0] / step) * step;
  let j = 0;
  for (let t = t0; j < pts.length; t += step) {
    const ms = []; let n = 0;
    while (j < pts.length && pts[j][0] < t + step) { n++; if (pts[j][1] != null) ms.push(pts[j][1]); j++; }
    if (!n) continue;
    ms.sort((a, b) => a - b);
    out.push({ t: t + step / 2, m: ms.length * 2 > n ? ms[ms.length >> 1] : null });
  }
  return out;
}
