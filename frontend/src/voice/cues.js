/**
 * Centralized voice cue dictionary keyed by language code.
 * Add new language keys (e.g. 'es', 'hi') here without touching coaching logic.
 */
export const VOICE_CUES = {
  en: {
    over_extended: 'Do not over-extend',
    over_flexed: 'Ease back, too deep',
    good_rep: 'Good rep',
    set_complete: 'Set complete. Great job.'
  }
};

export function getUnsafeDirection(angle, safeMin, safeMax) {
  if (angle === null || angle === undefined || !Number.isFinite(angle)) return null;
  if (Number.isFinite(safeMax) && angle > safeMax) return 'over_extended';
  if (Number.isFinite(safeMin) && angle < safeMin) return 'over_flexed';
  return null;
}

export function getCueText({ type, trackingConfig = null, lang = 'en' }) {
  const dict = VOICE_CUES[lang] || VOICE_CUES.en;
  if (type === 'over_extended') {
    return trackingConfig?.cue_over?.trim() || dict.over_extended;
  }
  if (type === 'over_flexed') {
    return trackingConfig?.cue_under?.trim() || dict.over_flexed;
  }
  return dict[type] || '';
}
