// The "Fix this" drill's brains (docs/vocal-coach-spec.md, Milestone 4). Pure TypeScript with no imports, so the
// same code runs in the browser (js/drill.js) and in the unit tests.
//
//   stepDrill    one pitch frame in: has the singer held the target long enough (a rep), and are they low, locked or high?
//   tickDrill    the clock: after about 30 seconds the drill lets go gracefully, so nobody ever feels stuck
//   retryDelta   the phrase was sung again: did the flagged note get closer to the middle than it was?
//   drillWords   the plain, warm words for each outcome (no note names, no cents)

export const DRILL = {
  maxS: 30, // the whole drill, then a graceful way out
  graceS: 0.3, // a breath or a blip (or a late frame) that doesn't break a hold
  minConf: 0.5, // frames less sure than this count as "not singing"
  retryMinNoteS: 0.3, // a note shorter than this isn't measured (the spec's gating rule)
  retryWindowS: 1.5, // how far from the original note the retry may look for it
  closerByCents: 10, // "closer" needs this much improvement
  frameS: 0.016, // SwiftF0 frames are 16 ms apart
} as const;

export interface DrillSpec { tolerance_cents: number; hold_s: number; reps: number }
export type Zone = 'quiet' | 'low' | 'locked' | 'high';
export interface DrillState {
  rep: number; // reps finished
  held: number; // seconds locked in the current rep
  lost: number; // seconds since the last locked frame
  elapsed: number; // seconds on the drill clock
  zone: Zone;
  phase: 'sing' | 'done' | 'timeout';
  repDone: boolean; // true for the one step that finished a rep (the screen cheers, then clears it)
}
export const newDrill = (): DrillState => ({ rep: 0, held: 0, lost: 0, elapsed: 0, zone: 'quiet', phase: 'sing', repDone: false });

// How far from the target a pitch is, in cents, in the nearest octave: a singer whose voice sits an octave
// away from the reference tone is just as right. null when it isn't a pitch.
export function centsFromTarget(f0: number, targetHz: number): number | null {
  if (!(f0 > 0) || !(targetHz > 0)) return null;
  const c = 1200 * Math.log2(f0 / targetHz);
  return ((((c + 600) % 1200) + 1200) % 1200) - 600;
}
const SEMI: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
// 'A4' → 440. null for anything that isn't a note name.
export function noteHz(name: string): number | null {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(String(name));
  if (!m) return null;
  const midi = 12 * (+m[3] + 1) + SEMI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  return 440 * 2 ** ((midi - 69) / 12);
}

// One pitch frame. cents: how far from the target (null: the singer isn't making a clear pitch). dt: seconds this
// frame covers. A rep needs hold_s in a row inside the tolerance; a short gap (graceS) doesn't break it, a longer
// one starts the hold over. Mutates and returns the state.
export function stepDrill(s: DrillState, spec: DrillSpec, dt: number, cents: number | null): DrillState {
  s.repDone = false;
  if (s.phase !== 'sing') return s;
  if (cents == null) s.zone = 'quiet';
  else s.zone = Math.abs(cents) <= spec.tolerance_cents ? 'locked' : cents < 0 ? 'low' : 'high';
  if (s.zone === 'locked') { s.held += dt; s.lost = 0; }
  else { s.lost += dt; if (s.lost > DRILL.graceS) s.held = 0; }
  if (s.held >= spec.hold_s) {
    s.rep++; s.held = 0; s.lost = 0; s.repDone = true;
    if (s.rep >= spec.reps) s.phase = 'done';
  }
  return s;
}
// Time passes (the clock, not the frames). Past the cap the drill ends with a graceful 'timeout'.
export function tickDrill(s: DrillState, dt: number, maxS: number = DRILL.maxS): DrillState {
  s.elapsed += dt;
  if (s.phase === 'sing' && s.elapsed >= maxS) s.phase = 'timeout';
  return s;
}

/* ---------- the retry ---------- */
export interface RetryNote { name: string; t0: number; t1: number; dur: number; offCents: number }
export interface RetryOrig { note?: string; t_start?: number; t_end?: number; center_cents?: number; type?: string }
export type Verdict = 'locked' | 'closer' | 'again' | 'unheard';
export interface Delta { verdict: Verdict; before: number | null; after: number | null; direction: 'low' | 'high' | null }

// The phrase was sung again. Looks for the same note the finding was about, near where it was, and says whether it
// moved toward the middle. Notes are on the song's clock (the same one the finding's times use).
export function retryDelta(orig: RetryOrig, spec: Pick<DrillSpec, 'tolerance_cents'>, notes: RetryNote[]): Delta {
  const before = typeof orig.center_cents === 'number' ? Math.abs(orig.center_cents) : null;
  const a = (orig.t_start ?? 0) - DRILL.retryWindowS, b = (orig.t_end ?? orig.t_start ?? 0) + DRILL.retryWindowS;
  const near = notes.filter((n) => n.name === orig.note && n.dur >= DRILL.retryMinNoteS && n.t1 >= a && n.t0 <= b);
  if (!near.length) return { verdict: 'unheard', before, after: null, direction: null };
  const n = near.reduce((x, y) => (y.dur > x.dur ? y : x));
  const after = Math.abs(n.offCents), direction = n.offCents < 0 ? 'low' : 'high';
  const verdict: Verdict = after <= spec.tolerance_cents ? 'locked' : before != null && after <= before - DRILL.closerByCents ? 'closer' : 'again';
  return { verdict, before, after: Math.round(after), direction };
}

/* ---------- the words (plain, warm, for all ages: no note names, no cents) ---------- */
export const DRILL_INTRO = 'Want to lock that note in? It takes about thirty seconds, then you can try that part again.';
export const drillWords = {
  tone: 'Listen to the note, then hum it back.',
  hold: 'Hold it right there.',
  up: 'Go up a touch.',
  down: 'Come down a touch.',
  quiet: 'Sing or hum the note you heard.',
  repDone: 'Nice. One more.',
  doneHead: 'You’ve got it',
  doneSub: 'Now try that part of the song again.',
  timeHead: 'Good practice',
  timeSub: 'That one’s a tricky note. Try that part of the song anyway.',
  noMic: 'Belt needs your mic for this. Turn it on, then try again.',
  getReady: 'Get ready.',
  singNow: 'Sing it.',
  listening: 'Belt is listening.',
};
export function retryWords(d: Delta): { head: string; line: string } {
  if (d.verdict === 'locked') return { head: 'You nailed it', line: 'That long note landed right in the middle. Love it.' };
  if (d.verdict === 'closer') return { head: 'Getting closer', line: 'That note moved a lot nearer to the middle. One more go?' };
  if (d.verdict === 'unheard') return { head: 'Couldn’t hear that part', line: 'Sing out a little more, a bit closer to the mic, and run it back.' };
  return { head: 'Run it back', line: d.direction === 'high' ? 'Still a touch high on that note. Ease it down just a hair.' : 'Still a touch low on that note. Lift it up just a hair.' };
}
