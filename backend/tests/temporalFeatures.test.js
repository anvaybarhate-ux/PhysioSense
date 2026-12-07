const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

async function loadModules() {
  const tfUrl = pathToFileURL(
    path.resolve(__dirname, '../../frontend/src/cv-engine/temporalFeatures.js')
  ).href;
  const repEngineUrl = pathToFileURL(
    path.resolve(__dirname, '../../frontend/src/cv-engine/repEngine.js')
  ).href;
  const tf = await import(tfUrl);
  const repEngine = await import(repEngineUrl);
  return { ...tf, ...repEngine };
}

describe('temporalFeatures pure module', () => {
  it('computes exact ROM, duration, phase durations, velocity, and 50-point trajectory on constant-velocity sequence', async () => {
    const { computeRepTemporalFeatures, TRAJECTORY_POINTS } = await loadModules();
    assert.equal(TRAJECTORY_POINTS, 50);

    // 0 -> 1000ms: 150 deg -> 50 deg (-100 deg/s)
    // 1000 -> 2000ms: 50 deg -> 150 deg (+100 deg/s)
    const frames = [];
    for (let t = 0; t <= 1000; t += 100) {
      frames.push({ timestamp_ms: t, angle: 150 - 0.1 * t });
    }
    for (let t = 1100; t <= 2000; t += 100) {
      frames.push({ timestamp_ms: t, angle: 50 + 0.1 * (t - 1000) });
    }

    const feat = computeRepTemporalFeatures(frames, {
      start_ms: 0,
      flex_enter_ms: 1000,
      end_ms: 2000
    });

    assert.equal(feat.rom, 100);
    assert.equal(feat.rep_duration_s, 2);
    assert.deepEqual(feat.phase_durations, { flex_phase_s: 1, extend_phase_s: 1 });
    assert.equal(feat.mean_velocity, 100);
    assert.equal(feat.peak_velocity, 100);
    assert.equal(feat.valid_frame_count, 21);
    assert.equal(feat.trajectory_50.length, 50);
    assert.equal(feat.trajectory_50[0], 150);
    assert.equal(feat.trajectory_50[49], 150);
    // Midpoint (~t=1000ms) should be near 50 deg
    assert.ok(feat.trajectory_50[24] <= 53 && feat.trajectory_50[25] <= 53);
  });

  it('produces lower normalized jerk for smooth sinusoidal motion than jerky motion', async () => {
    const { computeRepTemporalFeatures } = await loadModules();

    const smoothFrames = [];
    const jerkyFrames = [];
    const durationMs = 2000;
    const stepMs = 50;

    for (let t = 0; t <= durationMs; t += stepMs) {
      const phase = (2 * Math.PI * t) / durationMs;
      // Smooth cosine: 140 -> 40 -> 140
      const smoothAngle = 90 + 50 * Math.cos(phase);
      smoothFrames.push({ timestamp_ms: t, angle: smoothAngle });

      // Add high-frequency oscillation to simulate jerky movement
      const jitter = (t / stepMs) % 2 === 0 ? 8 : -8;
      const jerkyAngle = smoothAngle + (t === 0 || t === durationMs ? 0 : jitter);
      jerkyFrames.push({ timestamp_ms: t, angle: jerkyAngle });
    }

    const smoothFeat = computeRepTemporalFeatures(smoothFrames, {
      start_ms: 0,
      flex_enter_ms: 1000,
      end_ms: 2000
    });
    const jerkyFeat = computeRepTemporalFeatures(jerkyFrames, {
      start_ms: 0,
      flex_enter_ms: 1000,
      end_ms: 2000
    });

    assert.ok(smoothFeat.smoothness_normalized_jerk >= 0);
    assert.ok(
      jerkyFeat.smoothness_normalized_jerk > smoothFeat.smoothness_normalized_jerk * 2,
      `Expected jerky (${jerkyFeat.smoothness_normalized_jerk}) >> smooth (${smoothFeat.smoothness_normalized_jerk})`
    );
  });

  it('handles missing/null frames and edge cases (<2 valid frames) gracefully', async () => {
    const { computeRepTemporalFeatures, resampleTrajectory } = await loadModules();

    const sparseFrames = [
      { timestamp_ms: 0, angle: 140 },
      { timestamp_ms: 200, angle: null },
      { timestamp_ms: 400, angle: undefined },
      null,
      { timestamp_ms: 600, angle: Number.NaN },
      { timestamp_ms: 1000, angle: 40 },
      { timestamp_ms: 1500, angle: null },
      { timestamp_ms: 2000, angle: 140 }
    ];

    const feat = computeRepTemporalFeatures(sparseFrames, {
      start_ms: 0,
      flex_enter_ms: 1000,
      end_ms: 2000
    });

    assert.equal(feat.valid_frame_count, 3);
    assert.equal(feat.rom, 100);
    assert.equal(feat.rep_duration_s, 2);
    assert.equal(feat.trajectory_50.length, 50);
    assert.equal(feat.trajectory_50[0], 140);
    assert.equal(feat.trajectory_50[49], 140);
    assert.ok(feat.trajectory_50.every(v => Number.isFinite(v)));

    // Empty and single-frame edge cases
    const emptyFeat = computeRepTemporalFeatures([]);
    assert.equal(emptyFeat.rom, 0);
    assert.equal(emptyFeat.trajectory_50.length, 50);
    assert.deepEqual(resampleTrajectory([]), Array(50).fill(0));

    const oneFeat = computeRepTemporalFeatures([{ timestamp_ms: 100, angle: 85 }]);
    assert.equal(oneFeat.rom, 0);
    assert.equal(oneFeat.valid_frame_count, 1);
    assert.deepEqual(oneFeat.trajectory_50, Array(50).fill(85));
  });
});

describe('repEngine integration with temporalFeatures', () => {
  it('attaches temporal_features to repPhaseRecords and sessionRepSummaries while preserving landmarkSummary shape', async () => {
    const { createRepTracker } = await loadModules();

    const tracker = createRepTracker({
      trackingConfig: {
        landmark_triplet: ['12', '14', '16'],
        safe_min: 30,
        safe_max: 150,
        phase_low_threshold: 45,
        phase_high_threshold: 135
      },
      thresholdMode: 'fixed',
      targetReps: 5
    });

    // Simulate one clean rep with 100ms sampling
    const seq = [
      { t: 0, a: 145 },
      { t: 100, a: 120 },
      { t: 200, a: 90 },
      { t: 300, a: 60 },
      { t: 400, a: 40 }, // crosses phase_low_threshold (45) -> FLEXED
      { t: 500, a: 45 },
      { t: 600, a: 75 },
      { t: 700, a: 105 },
      { t: 800, a: 130 },
      { t: 900, a: 145 } // crosses phase_high_threshold (135) -> EXTENDED (rep 1 complete)
    ];

    for (const s of seq) {
      tracker.processFrame(s.a, s.t);
    }

    const summary = tracker.getSummary();
    assert.equal(summary.reps, 1);
    assert.equal(summary.repPhaseRecords.length, 1);
    assert.equal(summary.sessionRepSummaries.length, 1);

    const rec = summary.repPhaseRecords[0];
    assert.ok(rec.temporal_features, 'repPhaseRecords should include temporal_features');
    assert.equal(rec.temporal_features.rom, 105);
    assert.equal(rec.temporal_features.trajectory_50.length, 50);
    assert.ok(rec.temporal_features.rep_duration_s > 0);
    assert.ok(rec.temporal_features.mean_velocity > 0);
    assert.ok(rec.temporal_features.peak_velocity >= rec.temporal_features.mean_velocity);
    assert.ok(rec.temporal_features.phase_durations.extend_phase_s > 0);

    const repSum = summary.sessionRepSummaries[0];
    assert.deepEqual(repSum.temporal_features, rec.temporal_features);

    // Original 4-key landmarkSummary shape preserved
    assert.deepEqual(Object.keys(summary.landmarkSummary[0]).sort(), [
      'peak_extend_angle',
      'peak_flex_angle',
      'rep_number',
      'was_safe'
    ]);
  });
});
