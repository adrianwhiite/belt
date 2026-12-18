// The ship-gate scorecard (docs/vocal-coach-spec.md, section 6). Runs the app's pitch tracker (SwiftF0) and feature
// extractor over the whole synthetic suite (eval/suite.mjs), plus any labelled real takes in eval/real/, judges every
// finding against the truth, and prints each gate against its target. Exits 1 if a gate fails.
//
//   node eval/scorecard.mjs                 SwiftF0, synthetic suite + eval/real/ if it's there
//   node eval/scorecard.mjs --verbose       also list every wrong finding and every miss
//   node eval/scorecard.mjs --only=bleed,octave --tracker=yin --no-real --json=out.json
//   node eval/scorecard.mjs --set=flatSharp.cents=30 --set=voicing.minHz=60   try a threshold without editing config.ts
//
// eval/real/ is gitignored, so recordings never get committed. Put WAVs there with a manifest.json (see eval/README.md).
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeTake, validate, SCHEMA, detectAll, Resampler, yinInfer, CONFIG, fallbackCoach, validateCoach, coachFrom } from '../js/coach/index.js';
import { swiftF0Infer } from './harness.mjs';
import { suite, nameOf, CLASS_NAMES, SR } from './suite.mjs';
import { judge } from './judge.mjs';

const ROOT = dirname(fileURLToPath(import.meta.url));
const arg = (k) => { const a = process.argv.find((x) => x === `--${k}` || x.startsWith(`--${k}=`)); return a == null ? null : a.includes('=') ? a.split('=')[1] : true; };
const only = arg('only') ? String(arg('only')).split(',') : null, verbose = !!arg('verbose');

// ---- real takes: eval/real/manifest.json ----
// Any WAV (PCM 16/24/32-bit or float, mono or stereo, any rate).
export function readAnyWav(path) {
  const b = readFileSync(path); let p = 12, fmt = null, data = null;
  while (p + 8 <= b.length) { const id = b.toString('ascii', p, p + 4), size = b.readUInt32LE(p + 4); if (id === 'fmt ') fmt = { tag: b.readUInt16LE(p + 8), ch: b.readUInt16LE(p + 10), sr: b.readUInt32LE(p + 12), bits: b.readUInt16LE(p + 22) }; if (id === 'data') data = [p + 8, Math.min(size, b.length - p - 8)]; p += 8 + size + (size & 1); }
  if (!fmt || !data) throw new Error(`${path}: not a WAV`);
  const bps = fmt.bits / 8, n = Math.floor(data[1] / bps / fmt.ch), x = new Float32Array(n), fl = fmt.tag === 3 || (fmt.tag === 0xfffe && fmt.bits === 32 && false);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let c = 0; c < fmt.ch; c++) {
      const o = data[0] + (i * fmt.ch + c) * bps;
      s += fl ? b.readFloatLE(o) : fmt.bits === 16 ? b.readInt16LE(o) / 32768 : fmt.bits === 24 ? b.readIntLE(o, 3) / 8388608 : fmt.bits === 32 ? b.readInt32LE(o) / 2147483648 : (b[o] - 128) / 128;
    }
    x[i] = s / fmt.ch;
  }
  return { sr: fmt.sr, x };
}
const MIDI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midiOf = (name) => { const m = /^([A-G])(#|b)?(-?\d)$/.exec(name); if (!m) throw new Error(`bad note ${name}`); return MIDI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12 * (+m[3] + 1); };
function* realTakes() {
  const dir = join(ROOT, 'real'), mf = join(dir, 'manifest.json');
  if (!existsSync(mf)) return;
  for (const c of JSON.parse(readFileSync(mf, 'utf8')).clips) {
    if (only && !only.includes(c.class)) continue;
    const { sr, x } = readAnyWav(join(dir, c.file));
    const labels = (c.notes || []).map((l) => { const midi = midiOf(l.note), cents = l.cents ?? 0; return { t0: l.t0, t1: l.t1, midi, cents, note: nameOf(midi * 100 + cents), vib: l.vibrato_hz ? { rate: l.vibrato_hz } : null, wobble: !!l.wobble, scoop: l.scoop || null, center: l.center ?? !l.wobble }; });
    yield { name: 'real/' + c.file, cls: c.class, sr, x, labels, expect: c.expect || [], headphones: !!c.headphones, intro_end: c.intro_end, unusable: !!c.unusable, tags: { real: true }, real: true };
  }
}

// ---- run ----
async function framesOf(c, infer) {
  if (c.sr === SR) return detectAll(infer, c.x, 0);
  const rs = new Resampler(c.sr); return detectAll(infer, rs.push(c.x), -rs.delay);
}

async function main() {
  // --set=a.b=value: change one threshold for this run (to tune, then write the winner into src/coach/config.ts)
  for (const a of process.argv.filter((x) => x.startsWith('--set='))) {
    const [path, v] = a.slice(6).split('='), keys = path.split('.'); let o = CONFIG;
    for (const k of keys.slice(0, -1)) o = o[k];
    if (!(keys[keys.length - 1] in o)) { console.error(`no such setting: ${path}`); process.exit(2); }
    o[keys[keys.length - 1]] = Number(v); console.log(`set ${path} = ${v}`);
  }
  const tr = arg('tracker') || 'swiftf0', infer = tr === 'yin' ? yinInfer : await swiftF0Infer();
  if (!infer) { console.error('SwiftF0 is not vendored (vendor/swift-f0, vendor/onnxruntime-web)'); process.exit(2); }
  const t0 = performance.now(), results = [], faith = { shown: 0, ok: 0, kinds: { coach: 0, clean: 0, abstain: 0 } };
  const takes = [...suite(only), ...(arg('no-real') ? [] : realTakes())];
  for (const c of takes) {
    const frames = await framesOf(c, infer), A = analyzeTake({ frames: { ...frames, tracker: tr }, takeId: 'tk_' + c.name.replace(/\W/g, '_'), song: { id: 'eval' }, headphones: c.headphones, introEnd: c.intro_end });
    const errs = validate(A.findings, SCHEMA);
    results.push(judge(c, errs.length ? null : A, frames));
    if (!errs.length) { // what the coach says about this take must pass its own check (the model is pretended: it answers with the template, so the loop's check is what's tested)
      const F = A.findings, c1 = fallbackCoach(F), c2 = await coachFrom(F, async () => JSON.stringify({ headline: c1.headline, win: c1.win, fix: c1.fix, drill_intro: c1.drill_intro }));
      for (const x of [c1, c2]) { faith.shown++; faith.kinds[x.state]++; if (!validateCoach({ headline: x.headline, win: x.win, fix: x.fix, drill_intro: x.drill_intro }, F).length) faith.ok++; }
    }
  }
  const secs = (performance.now() - t0) / 1000;

  // ---- tally ----
  const pctS = (a, b) => (b ? `${((100 * a) / b).toFixed(1)}%` : '–');
  const tally = (rs) => {
    const fs = rs.flatMap((r) => r.findings), ok = fs.filter((x) => x.ok).length;
    const exp = rs.reduce((a, r) => a + r.clip.expect.length, 0), hit = rs.reduce((a, r) => a + r.hits.length, 0);
    const un = rs.filter((r) => r.clip.unusable), ab = un.filter((r) => r.abstained).length;
    const mae = rs.flatMap((r) => r.mae), used = rs.reduce((a, r) => a + r.used, 0), oct = rs.reduce((a, r) => a + r.octave, 0);
    return { n: rs.length, f: fs.length, ok, exp, hit, un: un.length, ab, mae, used, oct, stray: rs.reduce((a, r) => a + r.stray, 0), err: rs.filter((r) => r.error).length };
  };
  const all = tally(results), synth = results.filter((r) => !r.clip.real), real = results.filter((r) => r.clip.real);
  const row = (name, t) => console.log(`${name.padEnd(22)}${String(t.n).padStart(6)}${String(t.f).padStart(10)}${pctS(t.ok, t.f).padStart(11)}${`${t.hit}/${t.exp}`.padStart(9)}${pctS(t.hit, t.exp).padStart(8)}${(t.un ? `${t.ab}/${t.un}` : '').padStart(10)}${(t.mae.length ? (t.mae.reduce((a, b) => a + b, 0) / t.mae.length).toFixed(1) : '–').padStart(8)}${pctS(t.oct, t.used).padStart(9)}`);
  console.log(`\nBelt coach ship gate: ${tr === 'yin' ? 'YIN' : 'SwiftF0'}, ${results.length} takes (${synth.length} synthetic, ${real.length} real), ${secs.toFixed(0)} s\n`);
  console.log(`${'class'.padEnd(22)}${'takes'.padStart(6)}${'findings'.padStart(10)}${'precision'.padStart(11)}${'expected'.padStart(9)}${'recall'.padStart(8)}${'abstained'.padStart(10)}${'MAE c'.padStart(8)}${'octave'.padStart(9)}`);
  const classes = [...new Set([...CLASS_NAMES, ...results.map((r) => r.clip.cls)])];
  const per = {};
  for (const cls of classes) {
    const rs = synth.filter((r) => r.clip.cls === cls); if (!rs.length) continue;
    per[cls] = tally(rs); row(cls, per[cls]);
    if (cls === 'bleed') for (const s of [20, 10, 5, 'alone']) { const b = rs.filter((r) => r.clip.tags.snr === s); if (b.length) row(`  ${s === 'alone' ? 'song alone' : s + ' dB SNR'}`, tally(b)); }
  }
  if (real.length) { for (const cls of classes) { const rs = real.filter((r) => r.clip.cls === cls); if (rs.length) row(`real: ${cls}`, tally(rs)); } }
  row('all', all);

  // ---- the gates ----
  const good = results.filter((r) => r.clip.cls === 'good'), fsGood = good.filter((r) => r.findings.some((x) => /^(flat|sharp)_/.test(x.f.type))).length;
  const worst = Object.entries(per).filter(([, t]) => t.f).map(([c, t]) => [c, t.ok / t.f]).sort((a, b) => a[1] - b[1])[0] || ['–', 1];
  const maeAll = all.mae.length ? all.mae.reduce((a, b) => a + b, 0) / all.mae.length : NaN;
  const gates = [
    ['Finding precision, overall', '≥ 95%', all.f ? all.ok / all.f : 1, (v) => v >= 0.95, `${pctS(all.ok, all.f)} (${all.ok}/${all.f})`],
    ['Finding precision, worst class', '≥ 90%', worst[1], (v) => v >= 0.9, `${(worst[1] * 100).toFixed(1)}% (${worst[0]})`],
    ['False flat/sharp on good takes', '≤ 2%', good.length ? fsGood / good.length : 0, (v) => v <= 0.02, `${pctS(fsGood, good.length)} (${fsGood}/${good.length} takes)`],
    ['Finding recall', '≥ 80%', all.exp ? all.hit / all.exp : 1, (v) => v >= 0.8, `${pctS(all.hit, all.exp)} (${all.hit}/${all.exp})`],
    ['Note-centre MAE, sustained notes', '≤ 10 cents', maeAll, (v) => v <= 10, `${maeAll.toFixed(1)} cents (${all.mae.length} notes)`],
    ['Octave errors, frames used', '< 0.5%', all.used ? all.oct / all.used : 0, (v) => v < 0.005, `${pctS(all.oct, all.used)} (${all.oct}/${all.used})`],
    ['Abstain on unusable audio', '≥ 90%', all.un ? all.ab / all.un : 1, (v) => v >= 0.9, `${pctS(all.ab, all.un)} (${all.ab}/${all.un} takes)`],
  ];
  console.log(`\n${'gate'.padEnd(36)}${'target'.padEnd(13)}${'result'.padEnd(30)}`);
  let fail = all.err > 0;
  for (const [name, target, v, pass, txt] of gates) { const p = pass(v); fail ||= !p; console.log(`${name.padEnd(36)}${target.padEnd(13)}${txt.padEnd(30)}${p ? 'PASS' : 'FAIL'}`); }
  const fp = faith.shown ? faith.ok === faith.shown : false; fail ||= !fp;
  console.log(`${'Coach words pass the validator'.padEnd(36)}${'100%'.padEnd(13)}${`${pctS(faith.ok, faith.shown)} (${faith.ok}/${faith.shown}: ${faith.kinds.coach} coach, ${faith.kinds.clean} clean, ${faith.kinds.abstain} abstain)`.padEnd(30)}${fp ? 'PASS' : 'FAIL'}`);
  console.log('(a real model\'s faithfulness is judged on live answers: every one is validated before it is shown, and a miss becomes the template)');
  console.log(`\nAlso: ${all.stray} trusted frames came from no singing at all; ${all.err} takes failed the schema check.`);
  if (!real.length && !arg('no-real')) console.log('eval/real/: no real takes yet (see eval/README.md to add labelled phone recordings).');

  if (verbose) {
    console.log('\nWrong findings and misses:');
    for (const r of results) {
      const bad = r.findings.filter((x) => !x.ok);
      if (bad.length || r.misses.length || r.error || (r.clip.unusable && !r.abstained))
        console.log(`  ${r.clip.name.padEnd(16)} ${[...bad.map((x) => `✗ ${x.f.type}${x.f.note ? ' ' + x.f.note : ''}${x.f.center_cents != null ? ' ' + x.f.center_cents : ''}: ${x.why}`), ...r.misses.map((g) => `missed ${g.join('|')}`), ...(r.error ? [r.error] : []), ...(r.clip.unusable && !r.abstained ? ['did not abstain'] : [])].join('; ')}`);
    }
  }
  if (arg('json')) writeFileSync(String(arg('json')), JSON.stringify({ tracker: tr, takes: results.length, gates: gates.map(([name, target, v, pass]) => ({ name, target, value: v, pass: pass(v) })), classes: per }, null, 1));
  process.exit(fail ? 1 : 0);
}
main();
