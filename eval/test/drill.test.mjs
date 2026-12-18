// The "Fix this" drill (src/coach/drill.ts): the lock-and-hold state machine, the retry's before/after, and its words.
// No audio, no network. Run: node --test eval/test/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newDrill, stepDrill, tickDrill, centsFromTarget, noteHz, retryDelta, retryWords, drillWords, DRILL_INTRO, DRILL, BANNED } from '../../js/coach/index.js';

const spec = { tolerance_cents: 25, hold_s: 1.5, reps: 3 }, dt = DRILL.frameS;
// feed `s` seconds of frames at `cents`
const feed = (st, s, cents) => { let evs = 0; for (let i = 0; i < Math.round(s / dt); i++) { stepDrill(st, spec, dt, cents); if (st.repDone) evs++; } return evs; };

test('notes and octaves', () => {
  assert.ok(Math.abs(noteHz('A4') - 440) < 1e-9);
  assert.ok(Math.abs(noteHz('C4') - 261.6256) < 1e-3);
  assert.ok(Math.abs(noteHz('F#3') - 185) < 0.1 && Math.abs(noteHz('Bb3') - noteHz('A#3')) < 1e-9);
  assert.equal(noteHz('hello'), null);
  assert.ok(Math.abs(centsFromTarget(440, 440)) < 1e-9);
  assert.ok(Math.abs(centsFromTarget(220, 440)) < 1e-9, 'an octave down is just as right');
  assert.ok(Math.abs(centsFromTarget(880, 440)) < 1e-9);
  assert.ok(Math.abs(centsFromTarget(440 * 2 ** (-30 / 1200), 440) + 30) < 1e-6);
  assert.ok(Math.abs(centsFromTarget(110 * 2 ** (30 / 1200), 440) - 30) < 1e-6, 'two octaves down and 30 up still reads 30 up');
  assert.equal(centsFromTarget(0, 440), null);
  assert.equal(centsFromTarget(NaN, 440), null);
});

test('a steady hold finishes a rep, and three reps finish the drill', () => {
  const st = newDrill();
  assert.equal(feed(st, 1.4, 5), 0); assert.equal(st.rep, 0); assert.equal(st.zone, 'locked');
  assert.equal(feed(st, 0.2, 5), 1); assert.equal(st.rep, 1); assert.ok(st.held < 0.2); assert.equal(st.phase, 'sing');
  assert.equal(feed(st, 1.6, -20), 1); assert.equal(st.rep, 2);
  assert.equal(feed(st, 1.6, 24), 1); assert.equal(st.rep, 3); assert.equal(st.phase, 'done');
  stepDrill(st, spec, dt, 0); assert.equal(st.rep, 3, 'nothing counts after it is done');
});

test('low, locked and high, and the edge of the tolerance', () => {
  const st = newDrill();
  stepDrill(st, spec, dt, -40); assert.equal(st.zone, 'low');
  stepDrill(st, spec, dt, 40); assert.equal(st.zone, 'high');
  stepDrill(st, spec, dt, 25); assert.equal(st.zone, 'locked');
  stepDrill(st, spec, dt, -25); assert.equal(st.zone, 'locked');
  stepDrill(st, spec, dt, -25.1); assert.equal(st.zone, 'low');
  stepDrill(st, spec, dt, null); assert.equal(st.zone, 'quiet');
});

test('drifting out starts the hold over, but a blip does not', () => {
  const st = newDrill();
  feed(st, 1.0, 0); assert.ok(st.held > 0.95);
  feed(st, 0.2, 60); assert.ok(st.held > 0.95, 'a 0.2 s blip is forgiven');
  feed(st, 0.4, 0); assert.ok(st.held > 1.3, 'and the hold carries on from where it was');
  feed(st, 0.5, 60); assert.equal(st.held, 0, 'half a second out starts it over');
  feed(st, 0.4, null); assert.equal(st.rep, 0);
  assert.equal(feed(st, 1.5, 0), 1, 'a fresh full hold still counts');
});

test('a hold that keeps dropping out never counts', () => {
  const st = newDrill();
  for (let k = 0; k < 20; k++) { feed(st, 1.0, 0); feed(st, 0.5, 80); }
  assert.equal(st.rep, 0);
});

test('about 30 seconds in, the drill lets go with a timeout (never stuck)', () => {
  const st = newDrill();
  for (let i = 0; i < 119; i++) tickDrill(st, 0.25); assert.equal(st.phase, 'sing');
  tickDrill(st, 0.25); assert.equal(st.phase, 'timeout');
  feed(st, 3, 0); assert.equal(st.rep, 0, 'frames do nothing once it has timed out');
  const done = newDrill(); feed(done, 5, 0); assert.equal(done.phase, 'done'); tickDrill(done, 60); assert.equal(done.phase, 'done', 'finishing beats the clock');
  const short = newDrill(); tickDrill(short, 5, 4); assert.equal(short.phase, 'timeout', 'the cap can be changed');
});

const orig = { type: 'flat_sustain', note: 'E4', t_start: 78.2, t_end: 80.9, center_cents: -34 };
const note = (o) => ({ name: 'E4', t0: 78.0, t1: 80.5, dur: 2.5, offCents: -10, ...o });
test('the retry: locked, closer, again, unheard', () => {
  assert.deepEqual(retryDelta(orig, spec, [note({ offCents: -8 })]), { verdict: 'locked', before: 34, after: 8, direction: 'low' });
  assert.equal(retryDelta(orig, spec, [note({ offCents: 24.9 })]).verdict, 'locked');
  assert.equal(retryDelta(orig, spec, [note({ offCents: -40 })]).verdict, 'again', 'worse than before');
  const o2 = { ...orig, center_cents: -44 };
  assert.equal(retryDelta(o2, spec, [note({ offCents: -33 })]).verdict, 'closer');
  assert.equal(retryDelta(o2, spec, [note({ offCents: -35 })]).verdict, 'again', 'not enough of a move');
  assert.equal(retryDelta(orig, spec, [note({ offCents: 38 })]).direction, 'high', 'went the other way');
  assert.equal(retryDelta(orig, spec, []).verdict, 'unheard');
});

test('the retry only counts the same note near the same place', () => {
  assert.equal(retryDelta(orig, spec, [note({ name: 'F4' })]).verdict, 'unheard', 'a different note');
  assert.equal(retryDelta(orig, spec, [note({ t0: 60, t1: 63 })]).verdict, 'unheard', 'far away');
  assert.equal(retryDelta(orig, spec, [note({ t0: 77, t1: 77.2, dur: 0.2 })]).verdict, 'unheard', 'too short to measure');
  assert.equal(retryDelta(orig, spec, [note({ t0: 82, t1: 83, dur: 1, offCents: -5 })]).verdict, 'locked', 'a little late is still near');
  assert.equal(retryDelta(orig, spec, [note({ dur: 0.5, offCents: -60 }), note({ dur: 2.5, offCents: -3 })]).after, 3, 'the longest one counts');
});

test('every word shown is plain: no note names, cents, banned terms or dashes', () => {
  const all = [...Object.values(drillWords), DRILL_INTRO];
  for (const v of ['locked', 'closer', 'again', 'unheard']) for (const direction of ['low', 'high']) { const w = retryWords({ verdict: v, direction }); all.push(w.head, w.line); }
  for (const t of all) {
    assert.ok(!BANNED.test(t), t);
    assert.ok(!/[—;]|–|\bcents?\b|\b[A-G][#b]?\d\b|\bHz\b|\boctave/i.test(t), t);
    assert.ok(t.split(/\s+/).length <= 24, t);
  }
  assert.match(retryWords({ verdict: 'again', direction: 'high' }).line, /high/);
  assert.match(retryWords({ verdict: 'again', direction: 'low' }).line, /low/);
});
