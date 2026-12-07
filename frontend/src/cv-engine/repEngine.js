import { computeRepTemporalFeatures } from './temporalFeatures.js';

export const HYS_BUFFER = 5;
export const MIN_REP_DURATION_MS = 350;
export const CALIBRATION_TARGET_REPS = 5;
export const CALIBRATION_MIN_EXCURSION_DEG = 15;
export const DEFAULT_SPEED_MIN_S = 0.8;
export const DEFAULT_SPEED_MAX_S = 5.0;
export const DEFAULT_CONSISTENCY_MAX_SD = 15;
export const FRAMING_VISIBILITY_MIN = 0.65;
export const FRAMING_BOUNDS_MIN = 0.05;
export const FRAMING_BOUNDS_MAX = 0.95;
export const READINESS_VISIBILITY_MIN = 0.7;
export const READINESS_HOLD_MS = 1000;
export const LOW_LIGHT_WARN_MS = 3000;

export const LANDMARK_NAMES = {
  0: 'nose',
  11: 'left shoulder',
  12: 'right shoulder',
  13: 'left elbow',
  14: 'right elbow',
  15: 'left wrist',
  16: 'right wrist',
  23: 'left hip',
  24: 'right hip',
  25: 'left knee',
  26: 'right knee',
  27: 'left ankle',
  28: 'right ankle'
};

export function resolveMinRepDurationMs(trackingConfig, injuryProfile = null) {
  const exMin = Number.isFinite(Number(trackingConfig?.min_rep_duration_ms))
    ? Number(trackingConfig.min_rep_duration_ms)
    : MIN_REP_DURATION_MS;
  const injMin = Number.isFinite(Number(injuryProfile?.min_rep_duration_ms))
    ? Number(injuryProfile.min_rep_duration_ms)
    : 0;
  return Math.max(exMin, injMin);
}

export function isLandmarkUsable(lm, minVisibility = FRAMING_VISIBILITY_MIN) {
  if (!lm) return false;
  if (!Number.isFinite(lm.visibility) || lm.visibility < minVisibility) return false;
  if (!Number.isFinite(lm.x) || !Number.isFinite(lm.y)) return false;
  return (
    lm.x >= FRAMING_BOUNDS_MIN &&
    lm.x <= FRAMING_BOUNDS_MAX &&
    lm.y >= FRAMING_BOUNDS_MIN &&
    lm.y <= FRAMING_BOUNDS_MAX
  );
}

export function checkFrameUsability(landmarks, trackingConfig, minVisibility = FRAMING_VISIBILITY_MIN) {
  if (!Array.isArray(landmarks) || !trackingConfig?.landmark_triplet) {
    return { usable: false, missingJoints: ['tracked joints'], avgVisibility: 0 };
  }

  const indices = new Set(trackingConfig.landmark_triplet.map(Number));
  if (Array.isArray(trackingConfig.secondary_check?.landmark_triplet)) {
    for (const idx of trackingConfig.secondary_check.landmark_triplet) {
      indices.add(Number(idx));
    }
  }

  const missingJoints = [];
  let visSum = 0;
  let count = 0;

  for (const idx of indices) {
    const lm = landmarks[idx];
    const vis = Number.isFinite(lm?.visibility) ? lm.visibility : 0;
    visSum += vis;
    count += 1;
    if (!isLandmarkUsable(lm, minVisibility)) {
      missingJoints.push(LANDMARK_NAMES[idx] || `joint ${idx}`);
    }
  }

  return {
    usable: missingJoints.length === 0,
    missingJoints,
    avgVisibility: count > 0 ? visSum / count : 0
  };
}

export function calculateAngle(a, b, c) {
  const radians = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x);
  let angle = Math.abs((radians * 180.0) / Math.PI);
  if (angle > 180.0) angle = 360.0 - angle;
  return angle;
}

// World landmarks from a single RGB camera are model estimates, and thresholds tuned for 2d may not transfer.
export function calculateAngle3D(a, b, c) {
  const bax = a.x - b.x;
  const bay = a.y - b.y;
  const baz = (a.z ?? 0) - (b.z ?? 0);
  const bcx = c.x - b.x;
  const bcy = c.y - b.y;
  const bcz = (c.z ?? 0) - (b.z ?? 0);

  const magBA = Math.hypot(bax, bay, baz);
  const magBC = Math.hypot(bcx, bcy, bcz);
  if (magBA === 0 || magBC === 0) return 0;

  const cosTheta = Math.max(-1, Math.min(1, (bax * bcx + bay * bcy + baz * bcz) / (magBA * magBC)));
  return (Math.acos(cosTheta) * 180.0) / Math.PI;
}

export function computeFrameTripletConfidence(landmarks, triplet) {
  if (!Array.isArray(landmarks) || !Array.isArray(triplet) || triplet.length !== 3) return 0;
  const [iA, iB, iC] = triplet.map(Number);
  const vis = [landmarks[iA]?.visibility, landmarks[iB]?.visibility, landmarks[iC]?.visibility];
  if (vis.some(v => !Number.isFinite(v))) return 0;
  return Math.min(vis[0], vis[1], vis[2]);
}

export function classifyConfidenceLevel(frameConfidence, angleJitterDeg = 0) {
  if (frameConfidence >= 0.75 && angleJitterDeg <= 6) {
    return { level: 'Good', tip: 'Tracking looks clear.' };
  }
  if (frameConfidence >= 0.55 && angleJitterDeg <= 12) {
    return { level: 'Fair', tip: 'Improve lighting or hold steady.' };
  }
  return {
    level: 'Poor',
    tip: frameConfidence < 0.55
      ? 'Step back so your whole body is visible'
      : 'Improve lighting to reduce jitter'
  };
}

export function createConfidenceTracker({
  visibilityThreshold = FRAMING_VISIBILITY_MIN,
  poorConfidenceThreshold = 0.55,
  maxJitterDeg = 20
} = {}) {
  let totalFrames = 0;
  let aboveThresholdFrames = 0;
  let jitterSum = 0;
  let jitterCount = 0;
  let currentRepHadPoor = false;

  function recordFrame({ frameConfidence, rawAngle = null, smoothedAngle = null }) {
    if (!Number.isFinite(frameConfidence)) return;
    totalFrames += 1;
    if (frameConfidence >= visibilityThreshold) {
      aboveThresholdFrames += 1;
    }
    if (frameConfidence < poorConfidenceThreshold) {
      currentRepHadPoor = true;
    }
    if (Number.isFinite(rawAngle) && Number.isFinite(smoothedAngle)) {
      jitterSum += Math.abs(rawAngle - smoothedAngle);
      jitterCount += 1;
    }
  }

  function consumeRepFlag() {
    const flag = currentRepHadPoor;
    currentRepHadPoor = false;
    return flag;
  }

  function resetRepFlag() {
    currentRepHadPoor = false;
  }

  function getMetrics() {
    const confidence = totalFrames > 0 ? Number((aboveThresholdFrames / totalFrames).toFixed(3)) : 0;
    const meanJitterDeg = jitterCount > 0 ? jitterSum / jitterCount : 0;
    const stability = Number(Math.max(0, Math.min(1, 1 - meanJitterDeg / maxJitterDeg)).toFixed(3));
    return {
      confidence,
      stability,
      meanJitterDeg: Number(meanJitterDeg.toFixed(2)),
      low_confidence: confidence < 0.6
    };
  }

  return {
    recordFrame,
    consumeRepFlag,
    resetRepFlag,
    getMetrics
  };
}

export function getSafeState(angle, currentState, minIn, maxIn, minOut, maxOut) {
  if (currentState) {
    if (angle < minOut || angle > maxOut) return false;
    return true;
  } else {
    if (angle >= minIn && angle <= maxIn) return true;
    return false;
  }
}

/**
 * Computes effective safe range [safe_min, safe_max] and adaptive phase thresholds
 * [phase_low_threshold, phase_high_threshold] from an approved baseline:
 *   raw_min = rom_min - k * rom_sd
 *   raw_max = rom_max + k * rom_sd
 * Both are CLAMPED inside the exercise's clinical safety envelope [clinical_min, clinical_max].
 */
export function computeEffectiveSafeRange(safetyEnvelope, baseline, k = 2) {
  const clinicalMin = Number(safetyEnvelope?.safe_min);
  const clinicalMax = Number(safetyEnvelope?.safe_max);

  if (
    !baseline ||
    !Number.isFinite(baseline.rom_min) ||
    !Number.isFinite(baseline.rom_max) ||
    !Number.isFinite(baseline.rom_sd)
  ) {
    return {
      safe_min: clinicalMin,
      safe_max: clinicalMax,
      phase_low_threshold: Number(safetyEnvelope?.phase_low_threshold),
      phase_high_threshold: Number(safetyEnvelope?.phase_high_threshold),
      mode: 'fixed'
    };
  }

  const rawMin = baseline.rom_min - k * baseline.rom_sd;
  const rawMax = baseline.rom_max + k * baseline.rom_sd;
  const clampedMin = Math.min(clinicalMax, Math.max(clinicalMin, rawMin));
  const clampedMax = Math.max(clinicalMin, Math.min(clinicalMax, rawMax));

  if (clampedMin >= clampedMax) {
    return {
      safe_min: clinicalMin,
      safe_max: clinicalMax,
      phase_low_threshold: Number(safetyEnvelope?.phase_low_threshold),
      phase_high_threshold: Number(safetyEnvelope?.phase_high_threshold),
      mode: 'adaptive_clamped_fallback'
    };
  }

  const span = clampedMax - clampedMin;
  return {
    safe_min: Number(clampedMin.toFixed(2)),
    safe_max: Number(clampedMax.toFixed(2)),
    phase_low_threshold: Number((clampedMin + 0.15 * span).toFixed(2)),
    phase_high_threshold: Number((clampedMax - 0.15 * span).toFixed(2)),
    mode: 'adaptive'
  };
}

function scoreRange(minMeasured, maxMeasured, targetMin, targetMax, warnMargin = 10) {
  const hasMin = targetMin !== null && targetMin !== undefined && Number.isFinite(Number(targetMin));
  const hasMax = targetMax !== null && targetMax !== undefined && Number.isFinite(Number(targetMax));

  const passMin = !hasMin || minMeasured >= Number(targetMin);
  const passMax = !hasMax || maxMeasured <= Number(targetMax);
  if (passMin && passMax) return 'pass';

  const warnMin = !hasMin || minMeasured >= Number(targetMin) - warnMargin;
  const warnMax = !hasMax || maxMeasured <= Number(targetMax) + warnMargin;
  if (warnMin && warnMax) return 'warn';

  return 'fail';
}

function scoreScalarRange(value, targetMin, targetMax, warnFactor = 0.25) {
  if (value >= targetMin && value <= targetMax) return 'pass';
  const minWarn = targetMin * (1 - warnFactor);
  const maxWarn = targetMax * (1 + warnFactor);
  if (value >= minWarn && value <= maxWarn) return 'warn';
  return 'fail';
}

function aggregateStatuses(statuses) {
  if (statuses.length === 0) return 'not assessed';
  const failCount = statuses.filter(s => s === 'fail').length;
  const warnCount = statuses.filter(s => s === 'warn').length;
  if (failCount === 0 && warnCount === 0) return 'pass';
  if (failCount / statuses.length > 0.2) return 'fail';
  return 'warn';
}

/**
 * Evaluates session-level and per-rep explainable breakdown across:
 * rom, speed, alignment (optional secondary_check evaluated at target rep phase),
 * and consistency (>= 3 reps required).
 */
export function evaluateSessionBreakdown({
  trackingConfig,
  repsData = [],
  thresholdMode = 'fixed',
  baseline = null,
  k = 2
}) {
  const useAdaptive = thresholdMode === 'adaptive' && baseline?.status === 'approved';
  const effectiveRange = useAdaptive
    ? computeEffectiveSafeRange(trackingConfig, baseline, k)
    : {
        safe_min: trackingConfig.safe_min,
        safe_max: trackingConfig.safe_max,
        phase_low_threshold: trackingConfig.phase_low_threshold,
        phase_high_threshold: trackingConfig.phase_high_threshold,
        mode: 'fixed'
      };

  const mode_used = effectiveRange.mode === 'adaptive' ? 'adaptive' : 'fixed';
  const speedMin = Number.isFinite(Number(trackingConfig.speed_min_s))
    ? Number(trackingConfig.speed_min_s)
    : DEFAULT_SPEED_MIN_S;
  const speedMax = Number.isFinite(Number(trackingConfig.speed_max_s))
    ? Number(trackingConfig.speed_max_s)
    : DEFAULT_SPEED_MAX_S;
  const consistencyMaxSd = Number.isFinite(Number(trackingConfig.consistency_max_sd))
    ? Number(trackingConfig.consistency_max_sd)
    : DEFAULT_CONSISTENCY_MAX_SD;

  const secCheck =
    trackingConfig.secondary_check &&
    Array.isArray(trackingConfig.secondary_check.landmark_triplet) &&
    trackingConfig.secondary_check.landmark_triplet.length === 3
      ? trackingConfig.secondary_check
      : null;

  const secTargetMin = secCheck && secCheck.safe_min != null ? Number(secCheck.safe_min) : null;
  const secTargetMax = secCheck && secCheck.safe_max != null ? Number(secCheck.safe_max) : null;

  const per_rep = repsData.map((rep, idx) => {
    const romStatus = scoreRange(
      rep.peak_flex_angle,
      rep.peak_extend_angle,
      effectiveRange.safe_min,
      effectiveRange.safe_max
    );
    const speedStatus = scoreScalarRange(rep.duration_s, speedMin, speedMax);

    let alignment;
    const secVal = rep.secondary_angle_at_target;
    if (!secCheck || secVal === null || secVal === undefined || !Number.isFinite(Number(secVal))) {
      alignment = {
        status: 'not assessed',
        measured: null,
        target: secCheck ? { min: secTargetMin, max: secTargetMax } : null,
        label: secCheck?.label || null
      };
    } else {
      const val = Number(secVal);
      alignment = {
        status: scoreRange(val, val, secTargetMin, secTargetMax),
        measured: val,
        target: { min: secTargetMin, max: secTargetMax },
        label: secCheck.label || 'alignment'
      };
    }

    return {
      rep_number: rep.rep_number ?? idx + 1,
      rom: {
        status: romStatus,
        measured: { min: rep.peak_flex_angle, max: rep.peak_extend_angle },
        target: { min: effectiveRange.safe_min, max: effectiveRange.safe_max }
      },
      speed: {
        status: speedStatus,
        measured: rep.duration_s,
        target: { min: speedMin, max: speedMax }
      },
      alignment
    };
  });

  // Session-level ROM
  const romStatus = aggregateStatuses(per_rep.map(r => r.rom.status));
  const romMeasured =
    repsData.length > 0
      ? {
          min: Math.min(...repsData.map(r => r.peak_flex_angle)),
          max: Math.max(...repsData.map(r => r.peak_extend_angle))
        }
      : null;

  // Session-level Speed
  const meanDuration =
    repsData.length > 0
      ? Number((repsData.reduce((s, r) => s + r.duration_s, 0) / repsData.length).toFixed(2))
      : null;
  const speedStatus = repsData.length > 0 ? aggregateStatuses(per_rep.map(r => r.speed.status)) : 'not assessed';

  // Session-level Alignment
  const assessedAlignments = per_rep.filter(r => r.alignment.status !== 'not assessed');
  const alignmentCriterion =
    !secCheck || assessedAlignments.length === 0
      ? { status: 'not assessed', measured: null, target: null, label: secCheck?.label || null }
      : {
          status: aggregateStatuses(assessedAlignments.map(r => r.alignment.status)),
          measured: {
            min: Math.min(...assessedAlignments.map(r => r.alignment.measured)),
            max: Math.max(...assessedAlignments.map(r => r.alignment.measured))
          },
          target: { min: secTargetMin, max: secTargetMax },
          label: secCheck.label || 'alignment'
        };

  // Session-level Consistency: requires >= 3 reps
  let consistencyCriterion;
  if (repsData.length < 3) {
    consistencyCriterion = {
      status: 'not assessed',
      measured: null,
      target: { min: 0, max: consistencyMaxSd }
    };
  } else {
    const peaks = repsData.map(r => r.peak_flex_angle);
    const meanPeak = peaks.reduce((a, b) => a + b, 0) / peaks.length;
    const sd = Number(
      Math.sqrt(peaks.reduce((a, b) => a + (b - meanPeak) ** 2, 0) / peaks.length).toFixed(2)
    );
    const status = sd <= consistencyMaxSd ? 'pass' : sd <= consistencyMaxSd + 10 ? 'warn' : 'fail';
    consistencyCriterion = {
      status,
      measured: sd,
      target: { min: 0, max: consistencyMaxSd }
    };
  }

  const criteria = {
    rom: {
      status: romStatus,
      measured: romMeasured,
      target: { min: effectiveRange.safe_min, max: effectiveRange.safe_max }
    },
    speed: {
      status: speedStatus,
      measured: meanDuration,
      target: { min: speedMin, max: speedMax }
    },
    alignment: alignmentCriterion,
    consistency: consistencyCriterion
  };

  const statusPoints = { pass: 100, warn: 60, fail: 0 };
  const assessedCriteria = Object.values(criteria).filter(c => c.status !== 'not assessed');
  const breakdown_score =
    assessedCriteria.length > 0
      ? Math.round(assessedCriteria.reduce((acc, c) => acc + statusPoints[c.status], 0) / assessedCriteria.length)
      : 0;

  return {
    mode_used,
    breakdown_score,
    criteria,
    per_rep
  };
}

/**
 * Returns one short plain-language line per failed criterion for patient feedback.
 */
export function getFailedCriterionMessages(breakdown) {
  if (!breakdown?.criteria) return [];
  const { rom, speed, alignment, consistency } = breakdown.criteria;
  const messages = [];

  if (rom?.status === 'fail') {
    messages.push(`ROM: Keep your movement between ${rom.target.min}° and ${rom.target.max}°.`);
  }
  if (speed?.status === 'fail') {
    messages.push(`Speed: Aim for ${speed.target.min}s to ${speed.target.max}s per rep.`);
  }
  if (alignment?.status === 'fail') {
    const label = alignment.label ? ` (${alignment.label})` : '';
    const { min, max } = alignment.target || {};
    if (min != null && max != null) {
      messages.push(`Alignment${label}: Stay within ${min}° to ${max}°.`);
    } else if (min != null) {
      messages.push(`Alignment${label}: Keep angle at or above ${min}°.`);
    } else if (max != null) {
      messages.push(`Alignment${label}: Keep angle at or below ${max}°.`);
    }
  }
  if (consistency?.status === 'fail') {
    messages.push(`Consistency: Keep your peak angle steady across reps (spread ≤ ${consistency.target.max}°).`);
  }

  return messages;
}

/**
 * Calibration rep detector using peak-and-valley detection on the angle curve
 * (with minimum excursion prominence and minimum rep duration), completely
 * independent of fixed phase thresholds.
 */
export function createCalibrationTracker({
  targetReps = CALIBRATION_TARGET_REPS,
  minRepDurationMs = MIN_REP_DURATION_MS,
  minExcursionDeg = CALIBRATION_MIN_EXCURSION_DEG
} = {}) {
  let direction = 'UNKNOWN';
  let runMin = Infinity;
  let runMax = -Infinity;
  let startPeak = 0;
  let valleyAngle = Infinity;
  let peakAngle = -Infinity;
  let cycleStartTimeMs = 0;
  let reps = 0;
  const calibrationReps = [];

  function abortCurrentRep() {
    direction = 'UNKNOWN';
    runMin = Infinity;
    runMax = -Infinity;
    startPeak = 0;
    valleyAngle = Infinity;
    peakAngle = -Infinity;
    cycleStartTimeMs = 0;
  }

  function processFrame(jointAngle, nowMs) {
    if (jointAngle === null || jointAngle === undefined || !Number.isFinite(jointAngle)) {
      abortCurrentRep();
      return {
        jointSafe: true,
        reps,
        safeRepsCount: reps,
        setComplete: reps >= targetReps,
        justCompletedRep: false,
        aborted: true
      };
    }

    let justCompletedRep = false;
    let completedRepData = null;

    if (reps < targetReps) {
      if (direction === 'UNKNOWN') {
        if (jointAngle < runMin) runMin = jointAngle;
        if (jointAngle > runMax) runMax = jointAngle;

        if (runMax - jointAngle >= minExcursionDeg) {
          startPeak = runMax;
          valleyAngle = jointAngle;
          cycleStartTimeMs = nowMs;
          direction = 'DECREASING';
        } else if (jointAngle - runMin >= minExcursionDeg) {
          startPeak = jointAngle;
          valleyAngle = runMin;
          cycleStartTimeMs = nowMs;
          direction = 'INCREASING';
          peakAngle = jointAngle;
        }
      } else if (direction === 'DECREASING') {
        if (jointAngle < valleyAngle) {
          valleyAngle = jointAngle;
        }
        if (jointAngle >= valleyAngle + minExcursionDeg) {
          direction = 'INCREASING';
          peakAngle = jointAngle;
        }
      } else if (direction === 'INCREASING') {
        if (jointAngle > peakAngle) {
          peakAngle = jointAngle;
        }
        const returnedToStartPeak =
          jointAngle >= startPeak - 5 && peakAngle - valleyAngle >= minExcursionDeg;
        const reversedDownward =
          jointAngle <= peakAngle - minExcursionDeg && peakAngle - valleyAngle >= minExcursionDeg;

        if (returnedToStartPeak || reversedDownward) {
          const durationMs = nowMs - cycleStartTimeMs;
          if (durationMs >= minRepDurationMs) {
            reps += 1;
            justCompletedRep = true;
            completedRepData = {
              rep_number: reps,
              peak_flex_angle: Math.round(valleyAngle),
              peak_extend_angle: Math.round(Math.max(startPeak, peakAngle)),
              was_safe: true,
              duration_s: Number((durationMs / 1000).toFixed(3))
            };
            calibrationReps.push(completedRepData);
          }

          startPeak = peakAngle;
          valleyAngle = jointAngle;
          cycleStartTimeMs = nowMs;
          direction = 'DECREASING';
        }
      }
    }

    return {
      jointSafe: true,
      reps,
      safeRepsCount: reps,
      setComplete: reps >= targetReps,
      justCompletedRep,
      completedRepData
    };
  }

  return {
    processFrame,
    abortCurrentRep,
    getSummary: () => ({
      reps,
      safeRepsCount: reps,
      formScore: 100,
      calibrationReps: [...calibrationReps],
      landmarkSummary: calibrationReps.map(r => ({
        rep_number: r.rep_number,
        peak_flex_angle: r.peak_flex_angle,
        peak_extend_angle: r.peak_extend_angle,
        was_safe: true
      }))
    })
  };
}

/**
 * Pure rep-counting and safety-evaluation state machine.
 * In `fixed` mode (default), behaviour is identical to the Phase 3c/3d CameraView loop.
 * In `adaptive` mode, uses baseline-derived effective range and phase thresholds.
 * In `isCalibration` mode, delegates to peak/valley detection (`createCalibrationTracker`).
 */
export function createRepTracker({
  trackingConfig,
  thresholdMode = 'fixed',
  baseline = null,
  k = 2,
  targetReps = 10,
  minRepDurationMs = null,
  injuryProfile = null,
  isCalibration = false
}) {
  const resolvedMinRepMs =
    minRepDurationMs !== null && minRepDurationMs !== undefined
      ? minRepDurationMs
      : resolveMinRepDurationMs(trackingConfig, injuryProfile);

  if (isCalibration) {
    return createCalibrationTracker({ targetReps, minRepDurationMs: resolvedMinRepMs });
  }

  const useAdaptive = thresholdMode === 'adaptive' && baseline?.status === 'approved';
  const effectiveRange = useAdaptive
    ? computeEffectiveSafeRange(trackingConfig, baseline, k)
    : {
        safe_min: trackingConfig.safe_min,
        safe_max: trackingConfig.safe_max,
        phase_low_threshold: trackingConfig.phase_low_threshold,
        phase_high_threshold: trackingConfig.phase_high_threshold,
        mode: 'fixed'
      };

  const minInner = effectiveRange.safe_min + HYS_BUFFER;
  const maxInner = effectiveRange.safe_max - HYS_BUFFER;
  const minOuter = effectiveRange.safe_min - HYS_BUFFER;
  const maxOuter = effectiveRange.safe_max + HYS_BUFFER;

  const phaseLow = effectiveRange.phase_low_threshold;
  const phaseHigh = effectiveRange.phase_high_threshold;
  const evaluateAt = trackingConfig.secondary_check?.evaluate_at || 'peak_flexion';

  let jointSafe = true;
  let repState = 'START';
  let reps = 0;
  let repStartTimeMs = 0;
  let safeRepsCount = 0;
  let currentRepSafe = true;
  let currentRepAngles = { min: 180, max: 0 };
  let secondaryAtTarget = null;
  let frameCounter = -1;
  let startExtFrame = null;
  let flexEnterFrame = null;
  let startExtMs = null;
  let flexEnterMs = null;
  let currentRepFrames = [];
  const landmarkSummary = [];
  const repRecords = [];
  const confidenceTracker = createConfidenceTracker();
  let usedConfidenceMeta = false;
  const repPhaseRecords = [];
  const sessionRepSummaries = [];

  function abortCurrentRep() {
    repState = 'START';
    currentRepSafe = true;
    currentRepAngles = { min: 180, max: 0 };
    secondaryAtTarget = null;
    confidenceTracker.resetRepFlag();
    startExtFrame = null;
    flexEnterFrame = null;
    startExtMs = null;
    flexEnterMs = null;
    currentRepFrames = [];
  }

  function processFrame(jointAngle, nowMs, secondaryAngle = null, frameMeta = null) {
    if (frameMeta && Number.isFinite(frameMeta.frameConfidence)) {
      usedConfidenceMeta = true;
      confidenceTracker.recordFrame({
        frameConfidence: frameMeta.frameConfidence,
        rawAngle: frameMeta.rawAngle,
        smoothedAngle: jointAngle
      });
    }
    frameCounter += 1;
>>>>>>> research/metrics-harness
    if (jointAngle === null || jointAngle === undefined || !Number.isFinite(jointAngle)) {
      abortCurrentRep();
      return {
        jointSafe,
        reps,
        safeRepsCount,
        setComplete: reps >= targetReps,
        repState,
        justCompletedRep: false,
        aborted: true,
        effectiveRange
      };
    }

    jointSafe = getSafeState(jointAngle, jointSafe, minInner, maxInner, minOuter, maxOuter);

    let justCompletedRep = false;
    let completedRepData = null;

    if (reps < targetReps) {
      if (!jointSafe) {
        currentRepSafe = false;
      }

      const hasSec = secondaryAngle !== null && secondaryAngle !== undefined && Number.isFinite(secondaryAngle);
      if (jointAngle < currentRepAngles.min) {
        currentRepAngles.min = jointAngle;
        if (hasSec && (evaluateAt === 'peak_flexion' || evaluateAt === 'bottom')) {
          secondaryAtTarget = secondaryAngle;
        }
      }
      if (jointAngle > currentRepAngles.max) {
        currentRepAngles.max = jointAngle;
        if (hasSec && evaluateAt === 'peak_extension') {
          secondaryAtTarget = secondaryAngle;
        }
      }

      if (repState === 'EXTENDED' || repState === 'FLEXED') {
        currentRepFrames.push({ timestamp_ms: nowMs, angle: jointAngle });
      }

      if (repState === 'START') {
        if (jointAngle > phaseHigh) {
          repState = 'EXTENDED';
          currentRepSafe = true;
          currentRepAngles = { min: jointAngle, max: jointAngle };
          secondaryAtTarget = null;
          startExtFrame = frameCounter;
          startExtMs = nowMs;
          flexEnterFrame = null;
          flexEnterMs = null;
          currentRepFrames = [{ timestamp_ms: nowMs, angle: jointAngle }];
        }
      } else if (repState === 'EXTENDED') {
        if (jointAngle < phaseLow) {
          repState = 'FLEXED';
          repStartTimeMs = nowMs;
          flexEnterFrame = frameCounter;
          flexEnterMs = nowMs;
        }
      } else if (repState === 'FLEXED') {
        if (jointAngle > phaseHigh) {
          const durationMs = nowMs - repStartTimeMs;
          if (durationMs >= resolvedMinRepMs) {
            repState = 'EXTENDED';
            reps += 1;
            justCompletedRep = true;

            if (currentRepSafe) {
              safeRepsCount += 1;
            }

            const repLowConf = usedConfidenceMeta ? confidenceTracker.consumeRepFlag() : undefined;
            const temporal_features = computeRepTemporalFeatures(currentRepFrames, {
              start_ms: startExtMs ?? repStartTimeMs,
              flex_enter_ms: flexEnterMs ?? repStartTimeMs,
              end_ms: nowMs
            });

            repPhaseRecords.push({
              rep_number: reps,
              start_frame: startExtFrame ?? 0,
              end_frame: frameCounter,
              phase_boundaries: {
                start_ext_frame: startExtFrame ?? 0,
                flex_enter_frame: flexEnterFrame ?? frameCounter,
                end_ext_frame: frameCounter
              },
              temporal_features
            });
            startExtFrame = frameCounter;
            startExtMs = nowMs;
            flexEnterFrame = null;
            flexEnterMs = null;
            currentRepFrames = [{ timestamp_ms: nowMs, angle: jointAngle }];

            completedRepData = {
              rep_number: reps,
              peak_flex_angle: Math.round(currentRepAngles.min),
              peak_extend_angle: Math.round(currentRepAngles.max),
              was_safe: currentRepSafe,
              duration_s: Number((durationMs / 1000).toFixed(3)),
              secondary_angle_at_target: secondaryAtTarget !== null ? Math.round(secondaryAtTarget) : null,
              ...(repLowConf !== undefined ? { low_confidence: repLowConf } : {})
            };

            landmarkSummary.push({
              rep_number: completedRepData.rep_number,
              peak_flex_angle: completedRepData.peak_flex_angle,
              peak_extend_angle: completedRepData.peak_extend_angle,
              was_safe: completedRepData.was_safe,
              ...(repLowConf !== undefined ? { low_confidence: repLowConf } : {})
            });
            sessionRepSummaries.push({
              rep_number: completedRepData.rep_number,
              peak_flex_angle: completedRepData.peak_flex_angle,
              peak_extend_angle: completedRepData.peak_extend_angle,
              was_safe: completedRepData.was_safe,
              temporal_features
            });
            repRecords.push(completedRepData);

            currentRepSafe = true;
            currentRepAngles = { min: jointAngle, max: jointAngle };
            secondaryAtTarget = null;
          }
        }
      }
    }

    return {
      jointSafe,
      reps,
      safeRepsCount,
      setComplete: reps >= targetReps,
      repState,
      justCompletedRep,
      completedRepData,
      effectiveRange
    };
  }

  return {
    processFrame,
    abortCurrentRep,
    getSummary: () => {
      const assessmentBreakdown = evaluateSessionBreakdown({
        trackingConfig,
        repsData: repRecords,
        thresholdMode,
        baseline,
        k
      });
      return {
        reps,
        safeRepsCount,
        formScore: reps > 0 ? Math.round((safeRepsCount / reps) * 100) : 0,
        breakdownScore: assessmentBreakdown.breakdown_score,
        assessmentBreakdown,
        confidenceMetrics: confidenceTracker.getMetrics(),
        landmarkSummary: [...landmarkSummary],
        sessionRepSummaries: [...sessionRepSummaries],
        calibrationReps: [...repRecords],
        repPhaseRecords: [...repPhaseRecords],
        effectiveRange
      };
    }
  };
}
