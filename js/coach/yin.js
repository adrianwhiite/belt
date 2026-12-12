// A stand-in for SwiftF0 with the same shape (16 kHz in, one pitch and confidence per 256 samples out): YIN
// with parabolic refinement. It runs when the model can't load, and in tests that don't load the model.
// Takes it scores are marked tracker: 'yin'.
import { HOP, SR } from './stream.js';
export function yinFrames(audio, fmin = 60, fmax = 1100, win = 1024, thr = 0.15) {
    const n = Math.max(1, Math.floor(audio.length / HOP)), pitch = new Float32Array(n), confidence = new Float32Array(n);
    const tmin = Math.floor(SR / fmax), tmax = Math.min(Math.ceil(SR / fmin), win - 1), d = new Float32Array(tmax + 2);
    for (let i = 0; i < n; i++) {
        const s = i * HOP + HOP / 2 - win / 2; // a window centred on the frame's hop
        if (s < 0 || s + win + tmax > audio.length)
            continue;
        // difference function and its cumulative-mean normalisation
        let run = 0;
        d[0] = 1;
        const raw = new Float32Array(tmax + 2);
        for (let T = 1; T <= tmax + 1; T++) {
            let sum = 0;
            for (let k = 0; k < win; k++) {
                const df = audio[s + k] - audio[s + k + T];
                sum += df * df;
            }
            raw[T] = sum;
            run += sum;
            d[T] = run ? (sum * T) / run : 1;
        }
        let tau = -1;
        for (let T = tmin; T <= tmax; T++)
            if (d[T] < thr) {
                while (T + 1 <= tmax && d[T + 1] < d[T])
                    T++;
                tau = T;
                break;
            }
        if (tau < 0)
            continue;
        // parabolic refinement on the raw difference (YIN step 5)
        const a = raw[tau - 1], b = raw[tau], c = raw[tau + 1], den = a + c - 2 * b;
        const bt = den > 0 ? tau + (a - c) / (2 * den) : tau;
        pitch[i] = SR / bt;
        confidence[i] = Math.max(0, Math.min(1, 1 - d[tau]));
    }
    return { pitch, confidence };
}
export const yinInfer = async (audio) => yinFrames(audio);
