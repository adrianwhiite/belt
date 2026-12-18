// Every tunable number in Belt's vocal coach, in one place. They started from docs/vocal-coach-spec.md and were tuned
// in Milestone 2 against the ship gate (node eval/scorecard.mjs, which can try a value with --set=a.b=x). Change them
// the same way, never by feel, and say here why a number is what it is.
export const CONFIG = {
    // SwiftF0's frame grid: 16 kHz audio, one frame every 256 samples (16 ms)
    frame: { sampleRate: 16000, hop: 256, period: 0.016 },
    // the octave check on each voiced frame (stream.ts): 64 ms of audio, the first 8 multiples up to 4 kHz.
    // Measured on the eval suite: odd multiples of p/2 sit 19-45 dB under p's own on real notes and above -6 dB when the
    // tracker read the 2nd harmonic, so -10 dB splits them cleanly. Odd multiples of p sit above -7 dB on 99% of real
    // notes (a weak fundamental can reach -10) and at -10 to -15 dB on a voice read an octave low, so under -9 dB the
    // frame is marked unsure rather than corrected.
    octave: { window: 1024, harmonics: 8, maxHz: 4000, minHz: 40, halfDb: -10, oddDb: -9 },
    // a frame counts as sung when the tracker is at least this sure (SwiftF0 is calibrated so 0.5 = voiced)
    // (minHz stays at 60, under the lowest bass voices: the eval caught SwiftF0 reading a low singer two octaves down at
    // 69 Hz, but the octave check above now fixes that frame, and raising this to 75 changed nothing on the suite)
    voicing: { confidence: 0.5, minHz: 60, maxHz: 1600 },
    // the bleed floor: how loud the mic is when you aren't singing (the song through a speaker, the room)
    bleed: {
        minIntroS: 1.0, // an intro shorter than this isn't enough to measure; use the quiet frames instead
        floorPercentile: 0.5, // the floor is this percentile of the loudness in the intro (or the quiet frames)
        floorMinDb: -80, // digital silence would put the floor at -140; nothing real is that quiet
        marginSpeakerDb: 6, // on a speaker, a frame must be this much louder than the floor to count as you
        marginHeadphonesDb: 3, // with headphones there's little to leak, so a smaller margin
    },
    // how good the recording was overall
    quality: {
        good: { snrDb: 15, usable: 0.5 },
        fair: { snrDb: 8, usable: 0.25 },
        minUsableS: 3, // less than this much usable singing: say nothing about the take
    },
    // sections Belt won't coach: windows where the singing isn't clearly above the bleed, or isn't pitched
    abstain: { windowS: 5, minVoicedShare: 0.1, bleedUsableShare: 0.5, loudShare: 0.3, pitchedShare: 0.3 },
    // splitting the frame log into notes
    notes: {
        maxDropFrames: 2, // a note survives this many missing frames in a row
        smoothFrames: 9, // median filter before looking for note changes (~144 ms)
        splitCents: 70, // a move this far from the note's middle...
        splitFrames: 5, // ...held this many frames starts a new note
        minNoteS: 0.1, // shorter than this is a slide, not a note
        // a frame this far from its neighbours' median is an octave slip, not singing: it's left out (a real leap of
        // more than half an octave takes longer than the 9-frame median window to show up, so it isn't touched)
        spikeCents: 600,
    },
    // a note's pitch: the median of its middle, past the attack and before the release
    center: { skipOnsetS: 0.12, releaseS: 0.06, middleFrac: 0.6, minS: 0.3 },
    inTuneCents: 25,
    // held notes
    // (praiseMaxOffCents: a held note is only praised as in tune when it's clearly in tune. SwiftF0 reads notes near
    // 25 cents off 3-5 cents closer to centre, so at 25 a note really 26 cents sharp got praised in the eval; 20 leaves
    // room for that.)
    sustain: { minS: 0.4, longS: 1.5, unstableStdCents: 20, stableStdCents: 10, praiseMaxOffCents: 20 },
    // vibrato: a regular 4-8 Hz wobble, 3+ cycles, 30-150 cents peak to peak (praised, never flagged)
    vibrato: { minHz: 4, maxHz: 8, minCycles: 3, minExtentCents: 30, maxExtentCents: 150, minCorrelation: 0.45 },
    // sliding into notes, up from below (a scoop) or down from above
    // (an attack is a slide of at most maxAttackS that moves at least minAttackMoveCents, starting no more than
    // maxStartCents away from the note: further than that it's a different note, not a scoop)
    scoop: { startCents: 100, maxStartCents: 400, minGlideMs: 120, landWithinCents: 25, minRepeats: 3, maxAttackS: 0.3, minAttackMoveCents: 40 },
    // singing sharp or flat
    // (maxCents: past 45 cents a note is within measuring error (about 4 cents) of half-way to the next one, so which
    // note you were aiming for is a guess: the eval caught a note 45 flat of G#3 reported as 50 sharp of G3. Belt says
    // nothing about those. At 42 the suite lost 8 true findings for nothing; at 45 none.)
    flatSharp: { cents: 25, maxCents: 45, minRepeats: 3, maxFindings: 2 },
    bias: { minNotes: 10, minAbsCents: 15 },
    range: { lowPct: 0.05, highPct: 0.95 },
    phrase: { gapS: 0.25 },
    // a finding is only reported when the frames behind it are this confident on average (the spec's gating rules:
    // this; notes of 300 ms+ built only from frames clear of the bleed; and one 1.5 s note or the same thing 3+ times)
    findings: { minConfidence: 0.8 },
    // the 30-second fix drill (Milestone 4), set up from the first sharp or flat note
    drill: { toleranceCents: 25, holdS: 1.5, reps: 3, leadInS: 2.2 },
};
