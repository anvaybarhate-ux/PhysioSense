const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const voiceCoachUrl = pathToFileURL(
  path.resolve(__dirname, '../../frontend/src/voice/voiceCoach.js')
).href;
const cuesUrl = pathToFileURL(
  path.resolve(__dirname, '../../frontend/src/voice/cues.js')
).href;

describe('Voice coaching unit tests (mocked speechSynthesis)', () => {
  let createVoiceCoach, VOICE_CUES;

  before(async () => {
    ({ createVoiceCoach } = await import(voiceCoachUrl));
    ({ VOICE_CUES } = await import(cuesUrl));
  });

  function createMockSynth() {
    const spoken = [];
    let cancelled = 0;
    const synth = {
      speaking: false,
      pending: false,
      speak(utt) {
        spoken.push(utt.text);
      },
      cancel() {
        cancelled += 1;
        synth.speaking = false;
        synth.pending = false;
      }
    };
    class MockUtterance {
      constructor(text) {
        this.text = text;
        this.lang = '';
      }
    }
    return { synth, MockUtterance, spoken, getCancelled: () => cancelled };
  }

  it('selects over-extended or over-flexed cue by direction and respects per-exercise overrides', () => {
    const { synth, MockUtterance, spoken } = createMockSynth();
    let now = 10000;
    const coach = createVoiceCoach({ synth, UtteranceCtor: MockUtterance, nowFn: () => now });

    // Default cues
    coach.onUnsafeAngle({ angle: 165, safeMin: 30, safeMax: 150 });
    assert.equal(spoken[0], VOICE_CUES.en.over_extended);

    coach.onUnsafeAngle({ angle: 20, safeMin: 30, safeMax: 150 });
    assert.equal(spoken[1], VOICE_CUES.en.over_flexed);

    // Per-exercise overrides
    now += 5000;
    const cfg = { cue_over: 'Do not lock your elbow', cue_under: 'Stop higher' };
    coach.onUnsafeAngle({ angle: 160, safeMin: 30, safeMax: 150, trackingConfig: cfg });
    coach.onUnsafeAngle({ angle: 15, safeMin: 30, safeMax: 150, trackingConfig: cfg });
    assert.equal(spoken[2], 'Do not lock your elbow');
    assert.equal(spoken[3], 'Stop higher');
  });

  it('rate-limits the same cue within 4 seconds and allows it after 4 seconds', () => {
    const { synth, MockUtterance, spoken } = createMockSynth();
    let now = 1000;
    const coach = createVoiceCoach({ synth, UtteranceCtor: MockUtterance, nowFn: () => now });

    const r1 = coach.onUnsafeAngle({ angle: 160, safeMin: 30, safeMax: 150 });
    assert.equal(r1.spoken, true);

    now += 2500; // < 4000ms -> rate limited
    const r2 = coach.onUnsafeAngle({ angle: 162, safeMin: 30, safeMax: 150 });
    assert.equal(r2.spoken, false);
    assert.equal(r2.reason, 'rate_limited');

    now += 1500; // total 4000ms -> allowed again
    const r3 = coach.onUnsafeAngle({ angle: 162, safeMin: 30, safeMax: 150 });
    assert.equal(r3.spoken, true);
    assert.equal(spoken.length, 2);
  });

  it('never queues more than one utterance when synth is busy, and cancels on urgent set_complete or leave', () => {
    const { synth, MockUtterance, spoken, getCancelled } = createMockSynth();
    let now = 5000;
    const coach = createVoiceCoach({ synth, UtteranceCtor: MockUtterance, nowFn: () => now });

    synth.speaking = true;
    const blocked = coach.onUnsafeAngle({ angle: 160, safeMin: 30, safeMax: 150 });
    assert.equal(blocked.spoken, false);
    assert.equal(blocked.reason, 'busy');
    assert.equal(spoken.length, 0);

    // Urgent set_complete cancels current speech and speaks set complete
    const complete = coach.onSetComplete();
    assert.equal(complete.spoken, true);
    assert.equal(getCancelled(), 1);
    assert.equal(spoken[0], VOICE_CUES.en.set_complete);

    // Leaving page cancels speech
    coach.cancel();
    assert.equal(getCancelled(), 2);
  });

  it('speaks "Good rep" every 3 reps, respects mute toggle, and falls back to text when speechSynthesis is unavailable', () => {
    const { synth, MockUtterance, spoken } = createMockSynth();
    let now = 1000;
    const coach = createVoiceCoach({ synth, UtteranceCtor: MockUtterance, nowFn: () => now });

    assert.equal(coach.onRepCounted(1).spoken, false);
    assert.equal(coach.onRepCounted(2).spoken, false);
    assert.equal(coach.onRepCounted(3).spoken, true);
    assert.equal(spoken[0], VOICE_CUES.en.good_rep);

    coach.setMuted(true);
    now += 5000;
    assert.equal(coach.onRepCounted(6).reason, 'muted');

    // Unavailable speechSynthesis falls back to onCueText
    const fallbackLines = [];
    const fallbackCoach = createVoiceCoach({
      synth: null,
      UtteranceCtor: null,
      nowFn: () => now,
      onCueText: (txt) => fallbackLines.push(txt)
    });
    assert.equal(fallbackCoach.isAvailable(), false);
    const res = fallbackCoach.onUnsafeAngle({ angle: 170, safeMin: 30, safeMax: 150 });
    assert.equal(res.spoken, false);
    assert.equal(res.reason, 'unavailable');
    assert.deepEqual(fallbackLines, [VOICE_CUES.en.over_extended]);
  });
});
