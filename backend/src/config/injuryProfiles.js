/**
 * DRAFT placeholder injury-specific safety adjustments per body_part.
 * IMPORTANT: These values are DRAFT placeholders only — they MUST be reviewed
 * by a qualified physiotherapy professional before clinical use and are NOT
 * clinical guidance.
 */
const INJURY_PROFILES = {
  none: {
    label: 'None',
    body_parts: {}
  },
  post_op_knee: {
    label: 'Post-Op Knee',
    body_parts: {
      leg: {
        safe_max_reduction_deg: 15,
        safe_min_increase_deg: 15,
        min_rep_duration_ms: 800,
        suggested_max_reps_per_set: 8
      }
    }
  },
  shoulder_impingement: {
    label: 'Shoulder Impingement',
    body_parts: {
      shoulder: {
        safe_max_reduction_deg: 25,
        safe_min_increase_deg: 10,
        min_rep_duration_ms: 700,
        suggested_max_reps_per_set: 8
      }
    }
  },
  low_back_pain: {
    label: 'Low Back Pain',
    body_parts: {
      back: {
        safe_max_reduction_deg: 15,
        safe_min_increase_deg: 10,
        min_rep_duration_ms: 800,
        suggested_max_reps_per_set: 8
      },
      leg: {
        safe_max_reduction_deg: 10,
        safe_min_increase_deg: 10,
        min_rep_duration_ms: 700,
        suggested_max_reps_per_set: 8
      }
    }
  },
  elbow_tendinopathy: {
    label: 'Elbow Tendinopathy',
    body_parts: {
      arm: {
        safe_max_reduction_deg: 15,
        safe_min_increase_deg: 10,
        min_rep_duration_ms: 700,
        suggested_max_reps_per_set: 8
      }
    }
  }
};

const VALID_INJURY_PROFILES = Object.keys(INJURY_PROFILES);

/**
 * Validates optional limit_overrides against the exercise's base tracking_config.
 * Rejects any override that attempts to WIDEN the exercise's safe range.
 */
function validateLimitOverrides(exercise, limitOverrides) {
  if (!limitOverrides || typeof limitOverrides !== 'object') {
    return { valid: true };
  }

  const baseMin = Number(exercise?.tracking_config?.safe_min);
  const baseMax = Number(exercise?.tracking_config?.safe_max);

  const hasMin = limitOverrides.safe_min !== undefined && limitOverrides.safe_min !== null && limitOverrides.safe_min !== '';
  const hasMax = limitOverrides.safe_max !== undefined && limitOverrides.safe_max !== null && limitOverrides.safe_max !== '';

  const ovMin = hasMin ? Number(limitOverrides.safe_min) : baseMin;
  const ovMax = hasMax ? Number(limitOverrides.safe_max) : baseMax;

  if (!Number.isFinite(ovMin) || !Number.isFinite(ovMax)) {
    return { valid: false, error: 'limit_overrides safe_min and safe_max must be finite numbers' };
  }

  if (Number.isFinite(baseMin) && ovMin < baseMin) {
    return { valid: false, error: `limit_overrides.safe_min (${ovMin}) cannot widen below exercise safe_min (${baseMin})` };
  }
  if (Number.isFinite(baseMax) && ovMax > baseMax) {
    return { valid: false, error: `limit_overrides.safe_max (${ovMax}) cannot widen above exercise safe_max (${baseMax})` };
  }
  if (ovMin >= ovMax) {
    return { valid: false, error: 'Effective safe_min must be strictly less than safe_max' };
  }

  return { valid: true };
}

/**
 * Computes effective runtime limits as the TIGHTER of the exercise's tracking_config,
 * the matching body_part entry in the injury_profile, and optional limit_overrides.
 * Effective limits can NEVER widen the exercise's safe range.
 */
function computeEffectiveInjuryLimits(exercise, planItem = {}) {
  const cfg = exercise?.tracking_config || {};
  const baseMin = Number(cfg.safe_min);
  const baseMax = Number(cfg.safe_max);
  const baseMinDur = Number.isFinite(Number(cfg.min_rep_duration_ms)) ? Number(cfg.min_rep_duration_ms) : 350;

  const profileKey = planItem.injury_profile || 'none';
  const profile = INJURY_PROFILES[profileKey] || INJURY_PROFILES.none;
  const bodyPartKey = (exercise?.body_part || '').toLowerCase().trim();
  const adj = profile.body_parts?.[bodyPartKey] || null;

  let tightMin = baseMin;
  let tightMax = baseMax;
  let minRepDurationMs = baseMinDur;
  let suggestedMaxReps = null;

  if (adj) {
    if (Number.isFinite(baseMin) && Number.isFinite(adj.safe_min_increase_deg)) {
      tightMin = Math.max(tightMin, baseMin + adj.safe_min_increase_deg);
    }
    if (Number.isFinite(baseMax) && Number.isFinite(adj.safe_max_reduction_deg)) {
      tightMax = Math.min(tightMax, baseMax - adj.safe_max_reduction_deg);
    }
    if (Number.isFinite(adj.min_rep_duration_ms)) {
      minRepDurationMs = Math.max(minRepDurationMs, adj.min_rep_duration_ms);
    }
    if (Number.isFinite(adj.suggested_max_reps_per_set)) {
      suggestedMaxReps = adj.suggested_max_reps_per_set;
    }
  }

  const overrides = planItem.limit_overrides;
  if (overrides && typeof overrides === 'object') {
    if (overrides.safe_min !== undefined && overrides.safe_min !== null && Number.isFinite(Number(overrides.safe_min))) {
      tightMin = Math.max(tightMin, Number(overrides.safe_min));
    }
    if (overrides.safe_max !== undefined && overrides.safe_max !== null && Number.isFinite(Number(overrides.safe_max))) {
      tightMax = Math.min(tightMax, Number(overrides.safe_max));
    }
  }

  // Clamp strictly inside exercise base range
  if (Number.isFinite(baseMin)) tightMin = Math.max(baseMin, tightMin);
  if (Number.isFinite(baseMax)) tightMax = Math.min(baseMax, tightMax);

  return {
    injury_profile: VALID_INJURY_PROFILES.includes(profileKey) ? profileKey : 'none',
    safe_min: tightMin,
    safe_max: tightMax,
    min_rep_duration_ms: minRepDurationMs,
    suggested_max_reps_per_set: suggestedMaxReps
  };
}

module.exports = {
  INJURY_PROFILES,
  VALID_INJURY_PROFILES,
  validateLimitOverrides,
  computeEffectiveInjuryLimits
};
