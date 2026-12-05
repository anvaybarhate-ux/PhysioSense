import { getCueText, getUnsafeDirection } from './cues.js';

export const DEFAULT_COOLDOWN_MS = 4000;
export const DEFAULT_GOOD_REP_INTERVAL = 3;

export function createVoiceCoach({
  synth = typeof window !== 'undefined' ? window.speechSynthesis : null,
  UtteranceCtor = typeof window !== 'undefined' ? window.SpeechSynthesisUtterance : null,
  lang = 'en',
  cooldownMs = DEFAULT_COOLDOWN_MS,
  goodRepInterval = DEFAULT_GOOD_REP_INTERVAL,
  nowFn = () => Date.now(),
  onCueText = null
} = {}) {
  let muted = false;
  const lastSpokenAt = new Map();

  function isAvailable() {
    return Boolean(synth && typeof synth.speak === 'function' && UtteranceCtor);
  }

  function setMuted(nextMuted) {
    muted = Boolean(nextMuted);
    if (muted && synth && typeof synth.cancel === 'function') {
      synth.cancel();
    }
  }

  function isMuted() {
    return muted;
  }

  function cancel() {
    if (synth && typeof synth.cancel === 'function') {
      synth.cancel();
    }
  }

  function speakCue(cueKey, text, { urgent = false } = {}) {
    if (!text) return { spoken: false, reason: 'empty' };
    if (muted) return { spoken: false, reason: 'muted', text };

    const now = nowFn();
    const prev = lastSpokenAt.get(cueKey);
    if (prev !== undefined && now - prev < cooldownMs) {
      return { spoken: false, reason: 'rate_limited', text };
    }

    if (!isAvailable()) {
      lastSpokenAt.set(cueKey, now);
      if (onCueText) onCueText(text);
      return { spoken: false, reason: 'unavailable', text };
    }

    // Never queue more than one utterance
    if (synth.speaking || synth.pending) {
      if (!urgent) {
        return { spoken: false, reason: 'busy', text };
      }
      if (typeof synth.cancel === 'function') {
        synth.cancel();
      }
    }

    lastSpokenAt.set(cueKey, now);
    if (onCueText) onCueText(text);

    const utterance = new UtteranceCtor(text);
    utterance.lang = lang;
    synth.speak(utterance);
    return { spoken: true, text };
  }

  function onUnsafeAngle({ angle, safeMin, safeMax, trackingConfig = null }) {
    const direction = getUnsafeDirection(angle, safeMin, safeMax);
    if (!direction) return { spoken: false, reason: 'safe' };
    const text = getCueText({ type: direction, trackingConfig, lang });
    return speakCue(direction, text);
  }

  function onRepCounted(repCount) {
    if (!repCount || repCount % goodRepInterval !== 0) {
      return { spoken: false, reason: 'interval_skip' };
    }
    const text = getCueText({ type: 'good_rep', lang });
    return speakCue('good_rep', text);
  }

  function onSetComplete() {
    const text = getCueText({ type: 'set_complete', lang });
    return speakCue('set_complete', text, { urgent: true });
  }

  return {
    isAvailable,
    setMuted,
    isMuted,
    cancel,
    speakCue,
    onUnsafeAngle,
    onRepCounted,
    onSetComplete
  };
}
