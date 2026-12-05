const ALLOWED_STATUSES = new Set(['pass', 'warn', 'fail', 'not assessed']);
const ALLOWED_MODES = new Set(['fixed', 'adaptive']);
const EXPECTED_CRITERIA = ['rom', 'speed', 'alignment', 'consistency'];

function isFiniteOrNull(v) {
  return v === null || v === undefined || (typeof v === 'number' && Number.isFinite(v));
}

function isRangeOrScalarOrNull(v) {
  if (v === null || v === undefined) return true;
  if (typeof v === 'number') return Number.isFinite(v);
  if (typeof v === 'object' && !Array.isArray(v)) {
    return isFiniteOrNull(v.min) && isFiniteOrNull(v.max);
  }
  return false;
}

/**
 * Validates client-submitted assessment_breakdown (treated as untrusted input).
 * Returns { valid: true } or { valid: false, error }.
 */
function validateAssessmentBreakdown(bd) {
  if (!bd || typeof bd !== 'object' || Array.isArray(bd)) {
    return { valid: false, error: 'assessment_breakdown must be an object' };
  }

  if (!ALLOWED_MODES.has(bd.mode_used)) {
    return { valid: false, error: 'assessment_breakdown.mode_used must be fixed or adaptive' };
  }

  if (typeof bd.breakdown_score !== 'number' || !Number.isFinite(bd.breakdown_score) || bd.breakdown_score < 0 || bd.breakdown_score > 100) {
    return { valid: false, error: 'assessment_breakdown.breakdown_score must be a number between 0 and 100' };
  }

  if (!bd.criteria || typeof bd.criteria !== 'object' || Array.isArray(bd.criteria)) {
    return { valid: false, error: 'assessment_breakdown.criteria must be an object' };
  }

  for (const key of EXPECTED_CRITERIA) {
    const c = bd.criteria[key];
    if (!c || typeof c !== 'object' || Array.isArray(c)) {
      return { valid: false, error: `assessment_breakdown.criteria.${key} is required` };
    }
    if (!ALLOWED_STATUSES.has(c.status)) {
      return { valid: false, error: `assessment_breakdown.criteria.${key}.status is invalid` };
    }
    if (!isRangeOrScalarOrNull(c.measured)) {
      return { valid: false, error: `assessment_breakdown.criteria.${key}.measured is invalid` };
    }
    if (!isRangeOrScalarOrNull(c.target)) {
      return { valid: false, error: `assessment_breakdown.criteria.${key}.target is invalid` };
    }
  }

  if (!Array.isArray(bd.per_rep)) {
    return { valid: false, error: 'assessment_breakdown.per_rep must be an array' };
  }

  for (let i = 0; i < bd.per_rep.length; i++) {
    const rep = bd.per_rep[i];
    if (!rep || typeof rep !== 'object' || !Number.isInteger(rep.rep_number) || rep.rep_number < 1) {
      return { valid: false, error: `assessment_breakdown.per_rep[${i}].rep_number must be a positive integer` };
    }
    for (const k of ['rom', 'speed', 'alignment']) {
      const rc = rep[k];
      if (!rc || typeof rc !== 'object' || !ALLOWED_STATUSES.has(rc.status)) {
        return { valid: false, error: `assessment_breakdown.per_rep[${i}].${k}.status is invalid` };
      }
      if (!isRangeOrScalarOrNull(rc.measured)) {
        return { valid: false, error: `assessment_breakdown.per_rep[${i}].${k}.measured is invalid` };
      }
    }
  }

  return { valid: true };
}

module.exports = {
  validateAssessmentBreakdown
};
