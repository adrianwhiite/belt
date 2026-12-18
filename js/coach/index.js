// The coach's on-device entry point: frame log in, checked Findings JSON out.
import { extractFindings } from './extract.js';
import { SCHEMA } from './schema.js';
import { validate } from './validate.js';
export { CONFIG } from './config.js';
export { extractFindings, analyzeTake, notesOf, noteName, centsOf, vibratoOf } from './extract.js';
export { validate } from './validate.js';
export { SCHEMA } from './schema.js';
export { coachState, bestFix, bestWin, validateCoach, fallbackCoach, coachFrom, cleanFindings, parseModelJson, userMessage, SYSTEM_PROMPT, COACH, BANNED } from './coach.js';
export { Resampler, PitchStream, detectAll, finishFrames, octaveCheck, SR, HOP, PERIOD, FMIN, FMAX } from './stream.js';
export { DRILL, DRILL_INTRO, drillWords, retryWords, newDrill, stepDrill, tickDrill, centsFromTarget, noteHz, retryDelta } from './drill.js';
export { yinFrames, yinInfer } from './yin.js';
// Never hands on something that doesn't match docs/findings.schema.json: if it doesn't, the errors come back
// and findings is null (and the take is scored as usual).
export function findingsFor(input) {
    const f = extractFindings(input), errors = validate(f, SCHEMA);
    return { findings: errors.length ? null : f, errors };
}
