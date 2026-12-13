// Unit tests for the coach's measuring code. Run: node --test eval/test/*.test.mjs
// The measuring tests run once per tracker: the YIN stand-in, and SwiftF0 (the app's tracker) on the vendored
// onnxruntime-web build. The bar is the same for both.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { manifest, fixture, runFixture as run, readWav, framesOf, heldCents, DIR, trackers, swiftF0Infer } from '../harness.mjs';
import { join } from 'node:path';
import { Resampler, PitchStream, detectAll, yinInfer, validate, SCHEMA, extractFindings, centsOf } from '../../js/coach/index.js';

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

test('the schema check catches a malformed finding', () => {
  const bad = extractFindings({ frames: { t: [], f0: [], c: [], db: [], tracker: 'yin' }, takeId: 'x', song: { id: 's' }, headphones: true });
  bad.findings.push({ id: 'zz', type: 'breath_support', confidence: 2 });
  const errs = validate(bad, SCHEMA);
  assert.ok(errs.some((e) => e.includes('findings[0].id')) && errs.some((e) => e.includes('findings[0].type')) && errs.some((e) => e.includes('findings[0].confidence')), errs.join('; '));
});
