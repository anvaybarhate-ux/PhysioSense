const JOINT_PRESETS = {
  elbow: [12, 14, 16],     // rightShoulder, rightElbow, rightWrist
  knee: [23, 25, 27],      // leftHip, leftKnee, leftAnkle
  shoulder: [24, 12, 14],  // rightHip, rightShoulder, rightElbow
  hip: [12, 24, 26]        // rightShoulder, rightHip, rightKnee
};

/**
 * Validates and normalizes tracking_config for an exercise.
 * Requires: safe_min < phase_low_threshold < phase_high_threshold < safe_max,
 * all within [0, 180], and a valid 3-landmark MediaPipe triplet (or joint_preset).
 * Returns { valid: true, config } or { valid: false, error }.
 */
function validateTrackingConfig(input) {
  if (!input || typeof input !== 'object') {
    return { valid: false, error: 'tracking_config is required' };
  }

  let triplet = input.landmark_triplet;
  if ((!Array.isArray(triplet) || triplet.length === 0) && input.joint_preset) {
    triplet = JOINT_PRESETS[input.joint_preset];
  }

  if (!Array.isArray(triplet) || triplet.length !== 3) {
    return { valid: false, error: 'landmark_triplet must be an array of 3 MediaPipe landmark indices (or a valid joint_preset)' };
  }

  const numericTriplet = triplet.map(Number);
  if (numericTriplet.some(n => !Number.isInteger(n) || n < 0 || n > 32)) {
    return { valid: false, error: 'landmark_triplet indices must be integers between 0 and 32' };
  }

  const safe_min = Number(input.safe_min);
  const safe_max = Number(input.safe_max);
  const phase_low_threshold = Number(input.phase_low_threshold);
  const phase_high_threshold = Number(input.phase_high_threshold);

  const nums = [safe_min, safe_max, phase_low_threshold, phase_high_threshold];
  if (nums.some(n => !Number.isFinite(n))) {
    return { valid: false, error: 'safe_min, safe_max, phase_low_threshold, and phase_high_threshold must all be valid numbers' };
  }

  if (safe_min < 0 || safe_max > 180) {
    return { valid: false, error: 'Angles must be within 0 to 180 degrees' };
  }

  if (!(safe_min < phase_low_threshold && phase_low_threshold < phase_high_threshold && phase_high_threshold < safe_max)) {
    return {
      valid: false,
      error: 'Angle thresholds must satisfy: safe_min < phase_low_threshold < phase_high_threshold < safe_max'
    };
  }

  return {
    valid: true,
    config: {
      landmark_triplet: numericTriplet.map(String),
      safe_min,
      safe_max,
      phase_low_threshold,
      phase_high_threshold
    }
  };
}

module.exports = {
  JOINT_PRESETS,
  validateTrackingConfig
};
