// Every tunable number in Belt's vocal coach, in one place. These are starting values from
// docs/vocal-coach-spec.md; tune them against the eval harness (eval/), never by feel.
export const CONFIG = {
    // SwiftF0's frame grid: 16 kHz audio, one frame every 256 samples (16 ms)
    frame: { sampleRate: 16000, hop: 256, period: 0.016 },
    // a frame counts as sung when the tracker is at least this sure (SwiftF0 is calibrated so 0.5 = voiced)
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
    },
    // a note's pitch: the median of its middle, past the attack and before the release
    center: { skipOnsetS: 0.12, releaseS: 0.06, middleFrac: 0.6, minS: 0.3 },
    inTuneCents: 25,
    // held notes
    sustain: { minS: 0.4, longS: 1.5, unstableStdCents: 20, stableStdCents: 10 },
    // vibrato: a regular 4-8 Hz wobble, 3+ cycles, 30-150 cents peak to peak (praised, never flagged)
    vibrato: { minHz: 4, maxHz: 8, minCycles: 3, minExtentCents: 30, maxExtentCents: 150, minCorrelation: 0.45 },
    // sliding up into notes
    // (an attack is a slide of at most maxAttackS that moves at least minAttackMoveCents, starting no more than
    // maxStartBelowCents under the note: further than that it's a different note, not a scoop)
    scoop: { startBelowCents: 100, maxStartBelowCents: 400, minGlideMs: 120, landWithinCents: 25, minRepeats: 3, maxAttackS: 0.3, minAttackMoveCents: 40 },
    // singing sharp or flat
    flatSharp: { cents: 25, minRepeats: 3, maxFindings: 2 },
    bias: { minNotes: 10, minAbsCents: 15 },
    range: { lowPct: 0.05, highPct: 0.95 },
    phrase: { gapS: 0.25 },
    // a finding is only reported when the frames behind it are this confident on average
    findings: { minConfidence: 0.8 },
    // the 30-second fix drill (Milestone 4), set up from the first sharp or flat note
    drill: { toleranceCents: 25, holdS: 1.5, reps: 3, leadInS: 2.2 },
};
