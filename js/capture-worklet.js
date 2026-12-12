// Belt's capture tap (AudioWorklet): passes the mic, block by block, to the pitch worker, which turns it into
// SwiftF0 frames while you sing. Two ways to hand it over:
//   shared memory: a ring buffer both sides can read (only when the page is cross-origin isolated)
//   messages: blocks batched to about 40 ms and posted straight to the worker over its own port (everywhere else,
//     including letsbelt.com, which can't be isolated without breaking the YouTube player)
// Each batch carries the audio clock time of its first sample, so the worker can place it and notice gaps.
// Nothing here touches the live pitch dot, the monitor, or the take recording; it only listens.
const BATCH = 16; // blocks of 128 per message (about 43 ms at 48 kHz)

class BeltCapture extends AudioWorkletProcessor {
  constructor(opts) {
    super();
    const o = (opts && opts.processorOptions) || {};
    this.on = false; this.worker = null; this.buf = new Float32Array(BATCH * 128); this.n = 0; this.t = 0;
    if (o.sab) { this.ring = new Float32Array(o.sab, 16); this.head = new Int32Array(o.sab, 0, 4); this.size = this.ring.length; }
    this.port.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'port') this.worker = m.port;
      else if (m.type === 'run') {
        if (m.on && !this.on) { this.n = 0; if (this.ring) { Atomics.store(this.head, 0, 0); Atomics.store(this.head, 1, 0); } }
        if (!m.on && this.on) this.send();
        this.on = !!m.on;
      }
    };
  }
  send() {
    if (!this.n || !this.worker) { this.n = 0; return; }
    const data = this.buf.slice(0, this.n);
    this.worker.postMessage({ type: 'audio', t: this.t, data }, [data.buffer]);
    this.n = 0;
  }
  process(inputs) {
    if (!this.on) return true;
    const ch = inputs[0] && inputs[0][0], len = ch ? ch.length : 128;
    if (this.ring) {
      // ring: [0] samples written in total, [1] set once the start time below has gone to the worker
      const w = Atomics.load(this.head, 0);
      if (!Atomics.load(this.head, 1)) { Atomics.store(this.head, 1, 1); this.worker && this.worker.postMessage({ type: 'ring-start', t: currentTime }); }
      for (let i = 0; i < len; i++) this.ring[(w + i) % this.size] = ch ? ch[i] : 0;
      Atomics.store(this.head, 0, w + len);
      return true;
    }
    if (!this.n) this.t = currentTime;
    // a muted or missing input still counts as time passing: silence keeps the clock continuous
    if (ch) this.buf.set(ch, this.n); else this.buf.fill(0, this.n, this.n + len);
    this.n += len;
    if (this.n + 128 > this.buf.length) this.send();
    return true;
  }
}
registerProcessor('belt-capture', BeltCapture);
