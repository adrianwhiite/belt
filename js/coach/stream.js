// From the mic's own rate to SwiftF0's frames: a streaming resampler to 16 kHz, then SwiftF0's streaming
// rule (a frame is final once 10 later frames exist; 11 earlier frames reproduce the batch result), with its
// silence rule and its loudness measure. The model itself is passed in, so the same code runs SwiftF0 in the
// browser and a stand-in in tests.
export const SR = 16000, HOP = 256, PERIOD = HOP / SR, LOOKAHEAD = 10, LEFT = 11, SILENCE_PEAK = 1e-3;
export const FMIN = 46.875, FMAX = 2093.75;
// A low-pass (windowed sinc, cut at 7.2 kHz) then linear interpolation at 16 kHz. Streaming: the tail of each
// block is kept for the next. The filter delays the signal by (taps-1)/2 input samples; `delay` says how much
// in seconds, so frame times can be corrected.
export class Resampler {
    constructor(rateIn, taps = 63) {
        this.rateIn = rateIn;
        this.buf = new Float32Array(0);
        this.base = 0;
        this.pos = 0;
        this.ratio = rateIn / SR;
        if (rateIn === SR) {
            this.h = new Float32Array([1]);
            this.delay = 0;
            return;
        }
        const fc = 7200 / rateIn, m = taps - 1, h = new Float32Array(taps);
        let s = 0;
        for (let i = 0; i < taps; i++) {
            const x = i - m / 2, sinc = x === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * x) / (Math.PI * x), w = 0.54 - 0.46 * Math.cos(2 * Math.PI * i / m);
            h[i] = sinc * w;
            s += h[i];
        }
        for (let i = 0; i < taps; i++)
            h[i] /= s;
        this.h = h;
        this.delay = m / 2 / rateIn;
    }
    push(x) {
        if (this.rateIn === SR)
            return x.slice();
        const T = this.h.length, keep = this.buf, all = new Float32Array(keep.length + x.length);
        all.set(keep);
        all.set(x, keep.length);
        const end = this.base + all.length; // absolute index just past the last input sample
        const y = (j) => { let s = 0; const k0 = j - this.base; for (let k = 0; k < T; k++) {
            const q = k0 - k;
            if (q >= 0)
                s += this.h[k] * all[q];
        } return s; };
        const out = [];
        while (Math.floor(this.pos) + 1 < end) {
            const j = Math.floor(this.pos), f = this.pos - j;
            out.push(y(j) * (1 - f) + y(j + 1) * f);
            this.pos += this.ratio;
        }
        // keep enough history for the filter and the next interpolation
        const need = Math.max(0, Math.floor(this.pos) - (T - 1) - this.base);
        this.buf = all.slice(Math.min(need, all.length));
        this.base += Math.min(need, all.length);
        return Float32Array.from(out);
    }
}
// per frame: silence rule and loudness, exactly as SwiftF0's reference code does it
export function finishFrames(audio, pitch, conf) {
    const n = conf.length, f0 = [], c = [], db = [];
    let prevPow = 0;
    for (let i = 0; i < n; i++) {
        let peak = 0, pow = 0;
        for (let k = i * HOP; k < Math.min(audio.length, (i + 1) * HOP); k++) {
            const v = audio[k];
            pow += v * v;
            const a = v < 0 ? -v : v;
            if (a > peak)
                peak = a;
        }
        f0.push(pitch[i]);
        c.push(peak < SILENCE_PEAK ? 0 : conf[i]);
        db.push(20 * Math.log10(Math.max(Math.sqrt((prevPow + pow) / 512), 1e-7)));
        prevPow = pow;
    }
    return { f0, c, db };
}
// Streams 16 kHz audio through the model. push() returns the frames that became final; flush() the rest.
export class PitchStream {
    constructor(infer, t0 = 0) {
        this.infer = infer;
        this.t0 = t0;
        this.buf = new Float32Array(0);
        this.base = 0;
        this.emitted = 0;
    }
    async push(x) { this.append(x); return this.emit(false); }
    async flush() { return this.emit(true); }
    get frames() { return this.emitted; }
    append(x) { const a = new Float32Array(this.buf.length + x.length); a.set(this.buf); a.set(x, this.buf.length); this.buf = a; }
    async emit(final) {
        const first = this.emitted - this.base, avail = Math.floor(this.buf.length / HOP);
        const last = final ? avail : avail - LOOKAHEAD;
        const out = { t: [], f0: [], c: [], db: [] };
        if (last > first) {
            const r = await this.infer(this.buf), fr = finishFrames(this.buf, r.pitch, r.confidence);
            for (let i = first; i < Math.min(last, fr.c.length); i++) {
                out.t.push(this.t0 + (this.base + i) * PERIOD);
                out.f0.push(fr.f0[i]);
                out.c.push(fr.c[i]);
                out.db.push(fr.db[i]);
            }
            this.emitted += out.t.length;
        }
        if (final) {
            this.buf = new Float32Array(0);
            return out;
        }
        const keep = Math.max(0, this.emitted - LEFT) - this.base;
        if (keep > 0) {
            this.buf = this.buf.slice(keep * HOP);
            this.base += keep;
        }
        return out;
    }
}
// The whole take at once (songs from your own files on a speaker: the music-subtracted take), in windows the
// way SwiftF0's batch mode does it, so long songs don't need one giant model call.
export async function detectAll(infer, audio16k, t0 = 0, windowFrames = 1875) {
    const n = Math.max(1, Math.floor(audio16k.length / HOP)), out = { t: [], f0: [], c: [], db: [] };
    for (let start = 0; start < n; start += windowFrames) {
        const end = Math.min(start + windowFrames, n), left = Math.max(0, start - LEFT);
        const win = end < n ? audio16k.subarray(left * HOP, (end + LOOKAHEAD) * HOP) : audio16k.subarray(left * HOP);
        const r = await infer(win), fr = finishFrames(win, r.pitch, r.confidence);
        for (let i = start - left; i < end - left && i < fr.c.length; i++) {
            out.t.push(t0 + (left + i) * PERIOD);
            out.f0.push(fr.f0[i]);
            out.c.push(fr.c[i]);
            out.db.push(fr.db[i]);
        }
    }
    return out;
}
