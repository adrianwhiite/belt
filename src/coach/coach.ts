// The coach's words (docs/vocal-coach-spec.md, section 5). The LLM only phrases what the extractor measured, and
// this file is the check that it did. Pure TypeScript with no imports, so the very same file runs in the browser
// (js/coach/coach.js), in the Edge Function (supabase/functions/belt-ai/coach.ts, copied by tools/stamp.py) and in
// the unit tests.
//
//   coachState    what kind of take this was: 'coach' (one thing to fix), 'clean' or 'abstain'
//   validateCoach every sentence must point at a real finding and say only what that finding says
//   fallbackCoach plain, warm words built straight from the findings (no LLM, nothing to go wrong)
//   coachFrom     ask the LLM, check it, retry once, then fall back; always returns something fit to show

export interface CoachFinding { id: string; type: string; confidence: number; [k: string]: unknown }
export interface CoachFindings {
  take_id?: string;
  song?: { id?: string; [k: string]: unknown };
  capture?: { quality?: string; headphones?: boolean; [k: string]: unknown };
  summary?: unknown;
  findings: CoachFinding[];
  abstained?: unknown[];
  drill?: { target_note?: string; [k: string]: unknown } | null;
}
export interface Line { finding_id: string; text: string }
export interface CoachOut {
  headline: string;
  win: Line | null; // null only when the take had no win to point at
  fix: Line | null; // null on a clean take (and when audio was too noisy to coach)
  drill_intro: string; // on a clean take, the offer of a harder song
}
export type CoachState = 'coach' | 'clean' | 'abstain';
export interface Coach extends CoachOut { state: CoachState; source: 'llm' | 'template' }

export const COACH = {
  fixMinConfidence: 0.85, // the spec's bar for telling someone to fix something
  maxSentences: 2, // per field
  maxWords: 24, // a "short" sentence
  maxHeadlineChars: 60,
  centsStep: 5, // cents are only ever said rounded to the nearest 5
  model: 'claude-haiku-4-5', // a fast Haiku 4.5 class model; the Edge Function can override it with COACH_MODEL
} as const;

const FIXES = new Set(['flat_sustain', 'sharp_sustain', 'unstable_sustain', 'scoop_onset', 'flat_tendency', 'sharp_tendency']);
const isWin = (f: CoachFinding) => f.type.startsWith('win_');
const num = (v: unknown): v is number => typeof v === 'number' && isFinite(v);
const CENT_FIELDS = ['center_cents', 'bias_cents', 'stdev_cents', 'median_start_cents', 'extent_cents'];

// What the Edge Function accepts from the app: only the fields Findings JSON has, with the right kinds of value
// (so a made-up request can't smuggle other words to the model). Null when it isn't findings at all.
const TYPES = new Set([...FIXES, 'win_stable_sustain', 'win_vibrato']);
export function cleanFindings(x: unknown): CoachFindings | null {
  const o = x as any;
  if (!o || typeof o !== 'object' || !Array.isArray(o.findings) || o.findings.length > 40 || !o.capture || typeof o.capture.quality !== 'string') return null;
  const findings: CoachFinding[] = [];
  for (const f of o.findings) {
    if (!f || typeof f.id !== 'string' || f.id.length > 12 || !TYPES.has(f.type) || !num(f.confidence)) return null;
    const c: CoachFinding = { id: f.id, type: f.type, confidence: f.confidence };
    for (const [k, v] of Object.entries(f)) if (!(k in c) && num(v)) c[k] = v;
    if (typeof f.note === 'string' && /^[A-G][#b]?-?\d$/.test(f.note)) c.note = f.note;
    findings.push(c);
  }
  const q = String(o.capture.quality);
  return { take_id: typeof o.take_id === 'string' ? o.take_id.slice(0, 80) : '', song: { id: typeof o.song?.id === 'string' ? o.song.id.slice(0, 60) : '' },
    capture: { quality: q === 'good' || q === 'fair' ? q : 'poor', headphones: !!o.capture.headphones }, findings, drill: null };
}

/* ---------- what kind of take was it ---------- */
export function bestFix(F: CoachFindings): CoachFinding | null {
  let best: CoachFinding | null = null;
  for (const f of F.findings) if (FIXES.has(f.type) && f.confidence >= COACH.fixMinConfidence && (!best || f.confidence > best.confidence)) best = f;
  return best;
}
export function bestWin(F: CoachFindings): CoachFinding | null {
  let best: CoachFinding | null = null;
  for (const f of F.findings) if (isWin(f) && (!best || f.confidence > best.confidence)) best = f;
  return best;
}
// 'abstain': Belt couldn't hear the singing well enough to say anything honest. 'clean': nothing worth fixing.
export function coachState(F: CoachFindings): CoachState {
  if (!F.capture || F.capture.quality === 'poor') return 'abstain';
  return bestFix(F) ? 'coach' : 'clean';
}

/* ---------- the check ---------- */
// Words a singer never hears from Belt: the spec's forbidden claims and health claims, plus house words that are
// music jargon (CLAUDE.md: "no note names or music jargon shown to singers").
export const BANNED = /\b(breath\w*|diaphragm\w*|tension|tense|strain\w*|resonan\w*|placement|chest\s+voice|head\s+voice|mixed\s+voice|falsetto|register|nasal\w*|vowels?|health\w*|injur\w*|damag\w*|hoarse\w*|sore|pain\w*|hurt\w*|throat|vocal\s+(?:cords?|folds?)|doctor|medical|therap\w*|cure[sd]?|diagnos\w*)\b/i;
export const JARGON = /\b(cents?|semitones?|hz|hertz|octaves?|intonation|tessitura|pitch\s+class|frequency)\b/i;
const NOTE = /\b[A-G](?:#|♯|b|♭)?-?\d\b/g;
const CLOCK = /\b(\d{1,2}):(\d\d)\b/g;
const WORDS: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20 };
const r5 = (x: number) => Math.round(Math.abs(x) / COACH.centsStep) * COACH.centsStep;

// Everything a finding allows a sentence to say: its notes, its numbers (cents only rounded to the nearest 5) and
// its times (as seconds and as m:ss).
function allowed(fs: CoachFinding[]) {
  const nums = new Set<number>(), notes = new Set<string>(), secs = new Set<number>();
  for (const f of fs) {
    if (typeof f.note === 'string') notes.add(f.note.toLowerCase());
    for (const [k, v] of Object.entries(f)) {
      if (!num(v) || k === 'confidence') continue;
      if (CENT_FIELDS.includes(k)) nums.add(r5(v));
      else if (k === 't_start' || k === 't_end') { for (const s of [Math.round(v), Math.floor(v)]) { secs.add(s); nums.add(s); } }
      else if (k === 'median_glide_ms') { for (const x of [Math.round(v), Math.round(v / 10) * 10]) nums.add(x); }
      else if (k === 'rate_hz') { nums.add(Math.round(v)); nums.add(Math.round(v * 10) / 10); }
      else nums.add(v);
    }
  }
  return { nums, notes, secs };
}
function claims(text: string) {
  const notes = (text.match(NOTE) || []).map((n) => n.toLowerCase());
  let rest = text.replace(NOTE, ' ');
  const clocks = [...rest.matchAll(CLOCK)].map((m) => +m[1] * 60 + +m[2]);
  rest = rest.replace(CLOCK, ' ');
  const nums = [...rest.matchAll(/\d+(?:\.\d+)?/g)].map((m) => +m[0]);
  for (const w of rest.toLowerCase().match(/[a-z]+/g) || []) if (WORDS[w]) nums.push(WORDS[w]);
  return { notes, clocks, nums };
}
export const sentences = (t: string) => t.trim().split(/(?<=[.!?])\s+/).filter(Boolean);

// A problem with one piece of text, or null. `fs` are the findings it may draw on.
function textProblem(label: string, text: unknown, fs: CoachFinding[], plain: boolean, maxChars = 0): string | null {
  if (typeof text !== 'string' || !text.trim()) return `${label}: missing text`;
  if (/[—;]/.test(text)) return `${label}: no em dashes or semicolons`;
  const ss = sentences(text);
  if (ss.length > COACH.maxSentences) return `${label}: more than ${COACH.maxSentences} sentences`;
  if (ss.some((s) => s.split(/\s+/).length > COACH.maxWords)) return `${label}: sentences must be short`;
  if (maxChars && text.length > maxChars) return `${label}: too long`;
  if (BANNED.test(text)) return `${label}: uses a banned term (${text.match(BANNED)![0]})`;
  const A = allowed(fs), c = claims(text);
  if (plain) {
    if (JARGON.test(text)) return `${label}: music jargon (${text.match(JARGON)![0]})`;
    if (c.notes.length) return `${label}: note names aren't shown to singers`;
  }
  for (const n of c.notes) if (!A.notes.has(n)) return `${label}: note ${n} isn't in the finding`;
  for (const s of c.clocks) if (!A.secs.has(s)) return `${label}: time ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} isn't in the finding`;
  for (const n of c.nums) if (!A.nums.has(n)) return `${label}: number ${n} isn't in the finding`;
  return null;
}

// Words that say the opposite of what the finding measured: a scoop that came from above can't be "up from
// underneath", and a flat note can't be "high". ("higher" and "lower" are advice, so they pass.)
const UP_SLIDE = /\b(up|underneath|beneath|below|from\s+under)\b/i, DOWN_SLIDE = /\b(down|above|from\s+over)\b/i;
const SAYS_HIGH = /\b(sharp|high|crept|climbed)\b/i, SAYS_LOW = /\b(flat|low|sagged|sank|dipped|drooped)\b/i;
function directionProblem(f: CoachFinding, text: string): string | null {
  if (f.type === 'scoop_onset' && num(f.median_start_cents) && f.median_start_cents !== 0) {
    const fromAbove = f.median_start_cents > 0;
    if (fromAbove && UP_SLIDE.test(text)) return `fix: the slide came down from above, not up (${text.match(UP_SLIDE)![0]})`;
    if (!fromAbove && DOWN_SLIDE.test(text)) return `fix: the slide came up from underneath, not down (${text.match(DOWN_SLIDE)![0]})`;
  }
  if ((f.type === 'flat_sustain' || f.type === 'flat_tendency') && SAYS_HIGH.test(text)) return `fix: this note was low, not high (${text.match(SAYS_HIGH)![0]})`;
  if ((f.type === 'sharp_sustain' || f.type === 'sharp_tendency') && SAYS_LOW.test(text)) return `fix: this note was high, not low (${text.match(SAYS_LOW)![0]})`;
  return null;
}

// Checks a model's answer against the findings it was given. Returns the problems (empty when it's good to show).
// `plain` (the default) also keeps note names and cents out of the words, the way CLAUDE.md asks.
export function validateCoach(out: unknown, F: CoachFindings, opts: { plain?: boolean } = {}): string[] {
  const plain = opts.plain !== false, errs: string[] = [];
  const o = out as Record<string, any> | null;
  if (!o || typeof o !== 'object' || Array.isArray(o)) return ['the answer is not a JSON object'];
  const extra = Object.keys(o).filter((k) => !['headline', 'win', 'fix', 'drill_intro', 'state', 'source'].includes(k));
  if (extra.length) errs.push(`unexpected ${extra.join(', ')}`);
  const byId = new Map(F.findings.map((f) => [f.id, f]));
  const used: CoachFinding[] = [];
  for (const k of ['win', 'fix'] as const) {
    const part = o[k];
    if (part == null) continue; // missing is judged below
    if (typeof part !== 'object' || typeof part.finding_id !== 'string') { errs.push(`${k}: needs a finding_id and text`); continue; }
    const f = byId.get(part.finding_id);
    if (!f) { errs.push(`${k}: finding_id ${part.finding_id} isn't in FINDINGS`); continue; }
    if (k === 'win' && !isWin(f)) errs.push('win: must point at a win finding');
    if (k === 'fix' && !FIXES.has(f.type)) errs.push('fix: must point at something to fix');
    if (k === 'fix' && f.confidence < COACH.fixMinConfidence) errs.push(`fix: ${f.id} isn't sure enough to coach`);
    used.push(f);
    const p = textProblem(k, part.text, [f], plain) || (k === 'fix' && typeof part.text === 'string' ? directionProblem(f, part.text) : null);
    if (p) errs.push(p);
  }
  const state = coachState(F);
  if (state === 'coach' && !o.fix) errs.push('fix: missing');
  if (state !== 'coach' && o.fix) errs.push('fix: there is nothing to fix on this take');
  if (!o.win && bestWin(F) && state === 'coach') errs.push('win: missing');
  const p1 = textProblem('headline', o.headline, used, plain, COACH.maxHeadlineChars);
  if (p1) errs.push(p1);
  if (o.headline && sentences(String(o.headline)).length > 1) errs.push('headline: one sentence only');
  // the drill line may name only what the fix says (it can be empty until the drill exists)
  if (typeof o.drill_intro !== 'string') errs.push('drill_intro: missing');
  else if (o.drill_intro.trim()) { const p = textProblem('drill_intro', o.drill_intro, used, plain); if (p) errs.push(p); }
  return errs;
}

/* ---------- the templated fallback ---------- */
const clock = (s: number) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;
const around = (f: CoachFinding) => (num(f.t_start) ? ` around ${clock(f.t_start)}` : '');
const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const pick = <T,>(a: T[], seed: string) => a[hash(seed) % a.length];

const FIX_TEXT: Record<string, (f: CoachFinding) => string> = {
  flat_sustain: (f) => `Your long note${around(f)} sagged a touch low. Lift it up just a hair and it’ll lock in.`,
  sharp_sustain: (f) => `Your long note${around(f)} crept a touch high. Ease it back down a hair and it’ll lock in.`,
  unstable_sustain: (f) => `Your long note${around(f)} wobbled a bit. Hold it steady, like you’re drawing a straight line.`,
  scoop_onset: (f) => {
    const down = num(f.median_start_cents) && f.median_start_cents > 0, n = num(f.count) ? String(f.count) : 'a few';
    return `You slid ${down ? 'down' : 'up'} into ${n} notes from ${down ? 'above' : 'underneath'}. Try landing right on each one from the first beat.`;
  },
  flat_tendency: () => `Over the whole song you leaned a little low. Aim a touch higher and you’ll land right in the middle.`,
  sharp_tendency: () => `Over the whole song you leaned a little high. Aim a touch lower and you’ll land right in the middle.`,
};
const WIN_TEXT: Record<string, (f: CoachFinding) => string> = {
  win_stable_sustain: (f) => `Your long note${around(f)} held rock steady. That’s the good stuff.`,
  win_vibrato: (f) => `That held note${around(f)} had a lovely natural wobble. It sounded like a pro.`,
};
const HEADLINES = ['Nice one, and one easy tweak', 'You sounded great, with one thing to polish', 'So close to a perfect take'];

// Words from the findings alone. Always valid; the same findings always give the same words.
export function fallbackCoach(F: CoachFindings): Coach {
  const state = coachState(F), seed = F.take_id || '';
  if (state === 'abstain') {
    return { state, source: 'template', headline: 'Tough one to hear this time', win: null, fix: null,
      drill_intro: 'Belt couldn’t hear you clearly enough to coach. Try again with headphones on, and sing a little closer to the mic.' };
  }
  const w = bestWin(F), win = w && WIN_TEXT[w.type] ? { finding_id: w.id, text: WIN_TEXT[w.type](w) } : null;
  if (state === 'clean') {
    return { state, source: 'template', headline: 'A clean take', win, fix: null, drill_intro: 'Nothing to fix here. Ready for a harder song?' };
  }
  const x = bestFix(F)!;
  return { state, source: 'template', headline: pick(HEADLINES, seed), win, fix: { finding_id: x.id, text: FIX_TEXT[x.type](x) }, drill_intro: '' };
}

/* ---------- asking the LLM ---------- */
export const SYSTEM_PROMPT = `You are Belt's vocal coach for a karaoke app. You write a few warm, playful, specific words about one take.
You only phrase what was measured. FINDINGS is JSON from a pitch tracker. You never hear audio.

Reply with JSON only: {"headline": string, "win": {"finding_id": string, "text": string} or null, "fix": {"finding_id": string, "text": string}, "drill_intro": string}

Rules:
- "win" points at a finding whose type starts with "win_". "fix" points at a flat_sustain, sharp_sustain, unstable_sustain, scoop_onset, flat_tendency or sharp_tendency finding with confidence of 0.85 or more. Use each finding's own "id" as finding_id. If FINDINGS has no "win_" finding, set "win" to null.
- A scoop_onset finding has "slide": "up from underneath" (the singer started low and slid up) or "down from above" (started high and slid down). Describe the slide that way and never the other way round. flat_ findings mean the singer was low and sharp_ findings mean high.
- Every sentence must be about the one finding it points at. Say nothing the finding doesn't support.
- Use only numbers, notes and times that appear in that finding. Round cents to the nearest 5. Say times like 1:18.
- Plain words for all ages. Don't use note names, "cents", "octave", "semitone" or "Hz". Say a little low, a touch high, a wobble, a slide.
- Never mention breath support, diaphragm, tension, strain, resonance, placement, chest voice, head voice, nasal, vowels, or anything about health.
- Each text is at most 2 short sentences, with no more than 24 words in each. The headline is one short line of at most 60 characters.
- Playful and specific, no generic praise like "great job". No em dashes and no semicolons.
- drill_intro is one short sentence that invites them to try that fix again, or "" if you have nothing to add.`;

// What the model gets: the findings, without the take's id or anything else that isn't needed.
export function userMessage(F: CoachFindings, problems: string[] = []): string {
  const slim = { song: { id: F.song && F.song.id }, capture: { quality: F.capture && F.capture.quality, headphones: F.capture && F.capture.headphones }, findings: F.findings.map((f) => f.type === 'scoop_onset' && num(f.median_start_cents) && f.median_start_cents !== 0 ? { ...f, slide: f.median_start_cents > 0 ? 'down from above' : 'up from underneath' } : f), drill: F.drill || null };
  return `FINDINGS:\n${JSON.stringify(slim)}` + (problems.length ? `\n\nYour last answer was rejected: ${problems.join('; ')}. Fix those and answer again with JSON only.` : '');
}

export function parseModelJson(text: string): unknown {
  const t = String(text).trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  return JSON.parse(a >= 0 && b > a ? t.slice(a, b + 1) : t);
}

// Always resolves to a Coach that's safe to show. Only a 'coach' take goes to the model at all (a clean or
// unhearable take has nothing for it to phrase). One try plus one retry that says what was wrong; if the model
// errors, times out or fails the check twice, the template answers.
export async function coachFrom(F: CoachFindings, ask: (system: string, user: string) => Promise<string>, opts: { plain?: boolean; log?: (msg: string) => void } = {}): Promise<Coach> {
  const state = coachState(F);
  if (state !== 'coach') return fallbackCoach(F);
  let problems: string[] = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const out = parseModelJson(await ask(SYSTEM_PROMPT, userMessage(F, problems)));
      problems = validateCoach(out, F, opts);
      if (!problems.length) { const o = out as CoachOut; return { state, source: 'llm', headline: o.headline, win: o.win || null, fix: o.fix, drill_intro: o.drill_intro }; }
    } catch (e) { problems = ['the answer could not be read as JSON']; if (opts.log) opts.log(`coach attempt ${attempt + 1}: ${String((e as Error)?.message || e)}`); continue; }
    if (opts.log) opts.log(`coach attempt ${attempt + 1} rejected: ${problems.join('; ')}`);
  }
  return fallbackCoach(F);
}
