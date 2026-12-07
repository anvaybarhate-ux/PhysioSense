/**
 * Synthetic landmark sequence generator for unit-testing rep counter & hysteresis.
 * IMPORTANT: Synthetic results are for tests ONLY and are never reported as evidence.
 */

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussianNoise(rand, stdDeg) {
  if (!stdDeg || stdDeg <= 0) return 0;
  const u1 = Math.max(1e-7, rand());
  const u2 = rand();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return z * stdDeg;
}

/**
 * Builds a 33-landmark MediaPipe array where the given triplet [iA, iB, iC]
 * forms `angleDeg` at vertex B.
 */
export function generateLandmarkTripletForAngle(angleDeg, triplet = [12, 14, 16], visibility = 0.99) {
  const landmarks = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 0.99
  }));

  const [iA, iB, iC] = triplet.map(Number);
  const rad = (angleDeg * Math.PI) / 180;
  const len = 0.3;

  landmarks[iA] = { x: 0.5, y: 0.2, z: 0, visibility };
  landmarks[iB] = { x: 0.5, y: 0.5, z: 0, visibility };
  landmarks[iC] = {
    x: 0.5 + len * Math.sin(rad),
    y: 0.5 - len * Math.cos(rad),
    z: 0,
    visibility
  };

  return landmarks;
}

/**
 * Generates a synthetic sequence of landmark frames with known rep count and noise level.
 * Each rep follows a cosine trajectory: startAngle -> peakFlexAngle -> startAngle.
 */
export function generateSyntheticRepSequence({
  targetReps = 5,
  startAngle = 150,
  peakFlexAngle = 40,
  repDurationMs = 1800,
  fps = 30,
  noiseStdDeg = 0,
  dropRate = 0,
  triplet = [12, 14, 16],
  seed = 42
} = {}) {
  const rand = mulberry32(seed);
  const dtMs = 1000 / fps;
  const totalMs = targetReps * repDurationMs;
  const frames = [];

  const mid = (startAngle + peakFlexAngle) / 2;
  const amp = (startAngle - peakFlexAngle) / 2;

  for (let t = 0; t <= totalMs; t += dtMs) {
    const repPhase = ((t % repDurationMs) / repDurationMs) * 2 * Math.PI;
    const idealAngle = mid + amp * Math.cos(repPhase);
    const noisyAngle = Math.max(5, Math.min(175, idealAngle + gaussianNoise(rand, noiseStdDeg)));
    const dropped = dropRate > 0 && rand() < dropRate;

    frames.push({
      timestamp_ms: Math.round(t),
      ideal_angle: Number(idealAngle.toFixed(2)),
      landmarks: dropped ? null : generateLandmarkTripletForAngle(noisyAngle, triplet, 0.98)
    });
  }

  return {
    frames,
    expectedReps: targetReps,
    metadata: {
      synthetic: true,
      targetReps,
      noiseStdDeg,
      dropRate,
      fps,
      repDurationMs
    }
  };
}

/**
 * Generates a boundary-chatter sequence hovering around `phaseLowThreshold`
 * with +/- `chatterAmplitudeDeg` oscillation, then completing 1 full rep,
 * to verify hysteresis prevents false multiple rep counts.
 */
export function generateHysteresisChatterSequence({
  phaseLowThreshold = 45,
  chatterAmplitudeDeg = 3,
  baseHigh = 150,
  chatterSteps = 10,
  stepMs = 100,
  triplet = [12, 14, 16]
} = {}) {
  const frames = [];
  let t = 0;

  // Start extended
  for (let i = 0; i < 3; i++) {
    frames.push({ timestamp_ms: t, landmarks: generateLandmarkTripletForAngle(baseHigh, triplet) });
    t += stepMs;
  }

  // Descend to just below phaseLowThreshold and chatter within hysteresis band
  for (let i = 0; i < chatterSteps; i++) {
    const offset = i % 2 === 0 ? -chatterAmplitudeDeg : chatterAmplitudeDeg;
    const angle = phaseLowThreshold + offset;
    frames.push({ timestamp_ms: t, landmarks: generateLandmarkTripletForAngle(angle, triplet) });
    t += stepMs;
  }

  // Return to extended to complete exactly 1 rep
  for (let i = 0; i < 4; i++) {
    frames.push({ timestamp_ms: t, landmarks: generateLandmarkTripletForAngle(baseHigh, triplet) });
    t += stepMs;
  }

  return {
    frames,
    expectedReps: 1,
    metadata: { synthetic: true, type: 'hysteresis_chatter' }
  };
}
