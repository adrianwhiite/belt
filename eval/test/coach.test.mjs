// Unit tests for the coach's measuring code. Run: node --test eval/test/*.test.mjs
// The measuring tests run once per tracker: the YIN stand-in, and SwiftF0 (the app's tracker) on the vendored
// onnxruntime-web build. The bar is the same for both.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { manifest, fixture, runFixture as run, readWav, framesOf, heldCents, DIR, trackers, swiftF0Infer } from '../harness.mjs';
import { join } from 'node:path';
import { Resampler, PitchStream, detectAll, yinInfer, validate, SCHEMA, extractFindings, analyzeTake, centsOf, octaveCheck, CONFIG } from '../../js/coach/index.js';
import { correct } from '../judge.mjs';
import { suite } from '../suite.mjs';

const types = (r) => (r.findings ? r.findings.findings.map((f) => f.type) : []);

test('SwiftF0 is vendored and loads (the app would quietly fall back to YIN without it)', async () => {
  assert.ok(existsSync(new URL('../../vendor/onnxruntime-web/ort.wasm.min.mjs', import.meta.url)), 'vendor/onnxruntime-web');
  const s = await swiftF0Infer();
  assert.ok(s && s.tracker === 'swiftf0');
  console.log(`# SwiftF0 load ${s.ms.load} ms, warm-up ${s.ms.warm} ms (Node)`);
});

for (const [TR, infer] of await trackers()) {
const runFixture = (f) => run(f, infer);
const test_ = (name, fn) => test(`${TR}: ${name}`, fn);

test_('every fixture produces Findings JSON that matches docs/findings.schema.json', async () => {
  for (const f of manifest.fixtures) {
    const r = await runFixture(f);
    assert.deepEqual(r.errors, [], `${f.name}: ${r.errors.join('; ')}`);
    assert.ok(r.findings, f.name);
  }
});

test_('held notes come out within 5 cents', async () => {
  for (const name of ['sine_A3', 'sine_E4', 'sine_C5']) {
    const f = fixture(name), r = await runFixture(f), c = heldCents(r.frames, f);
    assert.ok(Math.abs(c) <= 5, `${name}: ${c.toFixed(2)} cents`);
  }
});

test_('notes off by a known amount are measured within 5 cents, and flagged only past 25', async () => {
  for (const name of ['flat_E4_-30', 'sharp_C4_+35', 'bleed_high_snr']) {
    const f = fixture(name), r = await runFixture(f), fx = r.findings.findings.find((x) => x.type === f.expect.fix);
    assert.ok(fx, `${name}: expected ${f.expect.fix}, got ${types(r).join(', ') || 'nothing'}`);
    assert.ok(Math.abs(fx.center_cents - f.expect.center_cents) <= 5, `${name}: ${fx.center_cents} vs ${f.expect.center_cents}`);
    assert.equal(fx.note, f.note);
    assert.ok(Math.abs(heldCents(r.frames, f, f.name.startsWith('bleed') ? 2.5 : 1, f.name.startsWith('bleed') ? 5 : 3) - f.cents) <= 5, `${name}: frames`);
  }
  const ok = await runFixture(fixture('flat_A3_-15'));
  assert.ok(!types(ok).some((t) => t === 'flat_sustain' || t === 'sharp_sustain'), `15 cents flat isn't flagged: ${types(ok)}`);
});

test_('vibrato is praised, and an irregular wobble is flagged as unsteady', async () => {
  const v = await runFixture(fixture('vibrato_G4_5.5hz')), w = v.findings.findings.find((x) => x.type === 'win_vibrato');
  assert.ok(w, `vibrato: ${types(v)}`);
  assert.ok(Math.abs(w.rate_hz - 5.5) <= 0.4, `rate ${w.rate_hz}`);
  assert.ok(Math.abs(w.extent_cents - 80) <= 15, `extent ${w.extent_cents}`);
  assert.ok(!types(v).includes('unstable_sustain'), 'vibrato is not unsteady');
  const u = await runFixture(fixture('unstable_D4'));
  assert.ok(types(u).includes('unstable_sustain'), `wobble: ${types(u)}`);
  assert.ok(!types(u).includes('win_vibrato') && !types(u).includes('win_stable_sustain'), `wobble isn't praised: ${types(u)}`);
  const s = await runFixture(fixture('sine_E4'));
  assert.ok(types(s).includes('win_stable_sustain') && !types(s).includes('unstable_sustain'), `steady: ${types(s)}`);
});

test_('scoops into notes are found; clean onsets are not', async () => {
  const s = await runFixture(fixture('scoops_x4')), f = s.findings.findings.find((x) => x.type === 'scoop_onset');
  assert.ok(f, `scoops: ${types(s)}`);
  assert.equal(f.count, 4);
  assert.ok(f.median_start_cents <= -120 && f.median_start_cents >= -200, `start ${f.median_start_cents}`);
  assert.ok(f.median_glide_ms >= 110 && f.median_glide_ms <= 200, `glide ${f.median_glide_ms}`);
  const c = await runFixture(fixture('clean_onsets_x4'));
  assert.ok(!types(c).includes('scoop_onset'), `clean: ${types(c)}`);
});

test_('silence and low-SNR speaker bleed abstain cleanly, with no findings', async () => {
  for (const name of ['silence', 'bleed_low_snr']) {
    const r = await runFixture(fixture(name));
    assert.deepEqual(r.findings.findings, [], `${name}: ${types(r)}`);
    assert.ok(r.findings.abstained.length >= 1, `${name}: abstained`);
    assert.equal(r.findings.drill, null);
  }
  const b = await runFixture(fixture('bleed_low_snr'));
  assert.equal(b.findings.abstained[0].reason, 'speaker_bleed');
});

test_('a speaker under a held note never reads as an unsteady note (octave slips are taken out)', async () => {
  const r = await runFixture(fixture('bleed_high_snr'));
  assert.ok(!types(r).includes('unstable_sustain'), `bleed_high_snr: ${types(r)}`);
});

test_('a flat held note sets up the fix drill a couple of seconds before it', async () => {
  const r = await runFixture(fixture('flat_E4_-30')), d = r.findings.drill;
  assert.ok(d && d.target_note === 'E4' && d.finding_id === 'f1' && d.retry_seek_s <= 0.5);
});

test_('the resampler keeps pitch: a 48 kHz sine lands within 5 cents at 16 kHz', async () => {
  const sr = 48000, x = new Float32Array(sr * 3);
  for (let i = 0; i < x.length; i++) x[i] = 0.25 * Math.sin(2 * Math.PI * 329.6276 * i / sr);
  const fr = await framesOf(x, sr, infer), c = heldCents(fr, { midi: 64 }, 0.5, 2.5);
  assert.ok(Math.abs(c) <= 5, `${c.toFixed(2)} cents`);
});

test_('streaming gives the same frames as the whole take at once', async () => {
  const { x } = readWav(join(DIR, 'scoops_x4.wav'));
  const st = await framesOf(x, 16000, infer), all = await detectAll(infer, x, 0);
  assert.equal(st.t.length, all.t.length);
  for (let i = 0; i < all.t.length; i++) { assert.ok(Math.abs(st.f0[i] - all.f0[i]) < 1e-3, `frame ${i}`); assert.ok(Math.abs(st.t[i] - all.t[i]) < 1e-6); }
});
}

// a voice-like tone: harmonics at 1/h, `sub` makes every other cycle louder (a pull toward half the pitch)
function voice(f, secs = 1, sub = 0, h1 = 1) {
  const x = new Float32Array(16000 * secs);
  for (let i = 0; i < x.length; i++) { const ph = 2 * Math.PI * f * i / 16000; let v = h1 * Math.sin(ph); for (let h = 2; h <= 12; h++) v += Math.sin(h * ph) / h; x[i] = 0.2 * v * (1 + sub * Math.cos(ph / 2)); }
  return x;
}
test('the octave check: a reading an octave (or two) high is corrected; one an octave low is marked unsure', () => {
  const x = voice(220), i = 30;
  assert.equal(octaveCheck(x, i, 220).hz, 220);
  assert.equal(octaveCheck(x, i, 220).unsure, false);
  assert.equal(octaveCheck(x, i, 440).hz, 220, 'read on the 2nd harmonic');
  assert.equal(octaveCheck(x, i, 880).hz, 220, 'two octaves high');
  assert.equal(octaveCheck(x, i, 110).unsure, true, 'an octave low');
  // a weak fundamental is still the fundamental, and isn't doubted
  const w = voice(196, 1, 0, 0.1);
  assert.equal(octaveCheck(w, i, 196).hz, 196); assert.equal(octaveCheck(w, i, 196).unsure, false);
  // every-other-cycle voices: SwiftF0 reads them an octave low; the check doubts that reading
  assert.equal(octaveCheck(voice(330, 1, 0.3), i, 165).unsure, true);
});

// a frame log straight from a pitch curve (cents per second of time), for testing the extractor on its own
function framesFrom(curve, secs, db = -20) {
  const F = { t: [], f0: [], c: [], db: [], tracker: 'yin' };
  for (let t = 0; t < secs; t += 0.016) { const c = curve(t); F.t.push(t); F.f0.push(c == null ? 0 : 440 * 2 ** ((c - 6900) / 1200)); F.c.push(c == null ? 0 : 0.95); F.db.push(c == null ? -70 : db); }
  return F;
}
const runCurve = (curve, secs) => extractFindings({ frames: framesFrom(curve, secs), takeId: 't', song: { id: 's' }, headphones: true });

test('scoops down from above are found too, and reported as positive', () => {
  // four notes, each sliding down into place from 180 cents above over 160 ms
  const f = runCurve((t) => { const k = Math.floor((t - 0.4) / 1.1), u = t - 0.4 - k * 1.1; if (t < 0.4 || k > 3 || u > 0.95) return null; return [6000, 6200, 6400, 6200][k] + (u < 0.16 ? 180 * (1 - u / 0.16) : 0); }, 5);
  const s = f.findings.find((x) => x.type === 'scoop_onset');
  assert.ok(s && s.count === 4 && s.median_start_cents >= 120, JSON.stringify(f.findings));
});

test('vibrato is praised only on a long note (1.5 s+) or three of them, like every finding', () => {
  const vib = (t0, d) => (t) => (t >= t0 && t < t0 + d ? 6700 + 40 * Math.sin(2 * Math.PI * 5.5 * t) : null);
  const one = (a, b) => (t) => a(t) ?? b(t);
  // one 1.0 s vibrato note among plain ones: not enough
  const short = runCurve(one(vib(0.4, 1.0), (t) => (t >= 1.6 && t < 4.6 ? 6400 : null)), 5);
  assert.ok(!short.findings.some((x) => x.type === 'win_vibrato'), JSON.stringify(short.findings));
  const long = runCurve(one(vib(0.4, 2.0), (t) => (t >= 2.6 && t < 4.6 ? 6400 : null)), 5);
  assert.ok(long.findings.some((x) => x.type === 'win_vibrato'), JSON.stringify(long.findings));
});

test('a note near half-way between two notes is not called flat or sharp (which note was meant is a guess)', () => {
  const f = runCurve((t) => (t >= 0.4 && t < 4 ? 6400 - 47 : null), 4.5);
  assert.ok(!f.findings.some((x) => /^(flat|sharp)_/.test(x.type)), JSON.stringify(f.findings));
  const g = runCurve((t) => (t >= 0.4 && t < 4 ? 6400 - 35 : null), 4.5);
  assert.ok(g.findings.some((x) => x.type === 'flat_sustain' && x.center_cents === -35), JSON.stringify(g.findings));
});

test('the scorecard judge only accepts findings the labels back up', () => {
  const clip = { unusable: false, labels: [{ t0: 1, t1: 3, midi: 64, cents: -32, note: 'E4', vib: null, wobble: false, scoop: null, center: true }, { t0: 3.2, t1: 5, midi: 67, cents: 2, note: 'G4', vib: { rate: 5.5 }, wobble: false, scoop: null, center: true }] };
  assert.deepEqual(correct({ type: 'flat_sustain', t_start: 1, t_end: 3, note: 'E4', center_cents: -30 }, clip), [true]);
  assert.equal(correct({ type: 'flat_sustain', t_start: 1, t_end: 3, note: 'E4', center_cents: -50 }, clip)[0], false, 'by too much');
  assert.equal(correct({ type: 'sharp_sustain', t_start: 1, t_end: 3, note: 'E4', center_cents: 30 }, clip)[0], false, 'wrong way');
  assert.equal(correct({ type: 'flat_sustain', t_start: 1, t_end: 3, note: 'E5', center_cents: -30 }, clip)[0], false, 'wrong octave');
  assert.equal(correct({ type: 'win_vibrato', t_start: 3.2, t_end: 5, note: 'G4', rate_hz: 5.6 }, clip)[0], true);
  assert.equal(correct({ type: 'win_stable_sustain', t_start: 1, t_end: 3, note: 'E4' }, clip)[0], false, 'a flat note is not a win');
  assert.equal(correct({ type: 'unstable_sustain', t_start: 3.2, t_end: 5, note: 'G4' }, clip)[0], false, 'vibrato is not unsteady');
  assert.equal(correct({ type: 'win_stable_sustain', t_start: 1, t_end: 3, note: 'E4' }, { ...clip, unusable: true })[0], false);
});

test('the ship-gate suite is the same every time, and covers all 9 classes', () => {
  const a = [...suite(['bleed'])].slice(0, 2), b = [...suite(['bleed'])].slice(0, 2);
  for (let k = 0; k < 2; k++) { assert.equal(a[k].name, b[k].name); assert.equal(a[k].x.length, b[k].x.length); for (let i = 0; i < a[k].x.length; i += 997) assert.equal(a[k].x[i], b[k].x[i]); }
  const counts = {}; for (const c of suite(['good', 'unusable'])) counts[c.cls] = (counts[c.cls] || 0) + 1;
  assert.deepEqual(counts, { good: 60, unusable: 30 });
});

test('the schema check catches a malformed finding', () => {
  const bad = extractFindings({ frames: { t: [], f0: [], c: [], db: [], tracker: 'yin' }, takeId: 'x', song: { id: 's' }, headphones: true });
  bad.findings.push({ id: 'zz', type: 'breath_support', confidence: 2 });
  const errs = validate(bad, SCHEMA);
  assert.ok(errs.some((e) => e.includes('findings[0].id')) && errs.some((e) => e.includes('findings[0].type')) && errs.some((e) => e.includes('findings[0].confidence')), errs.join('; '));
});
