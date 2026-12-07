/**
 * Experiment A: Fixed vs Adaptive thresholds, replaying the same recordings in both modes.
 * Usage: node research/eval/run_experiment_A.js [--input research/data/raw] [--seed 42]
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const EVAL_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(EVAL_DIR, '../..');
import {
  computeClassificationMetrics,
  computeMAE,
  computeRepCountAccuracy,
  loadRecordingJsons,
  rowsToCsv,
  writeExperimentArtifacts
} from './metrics.js';
import { renderGroupedBarSvg } from './svgCharts.js';

const DEFAULT_TRACKING_CONFIG = {
  landmark_triplet: ['12', '14', '16'],
  safe_min: 30,
  safe_max: 150,
  phase_low_threshold: 45,
  phase_high_threshold: 135
};

function deriveBaselineFromRecording(rec) {
  const reps = Array.isArray(rec.reps) ? rec.reps : [];
  if (reps.length === 0) return null;
  const flexAngles = [];
  const extendAngles = [];
  const frames = Array.isArray(rec.frames) ? rec.frames : [];
  for (const rep of reps) {
    const slice = frames.filter(f => f.frame_index >= rep.start_frame && f.frame_index <= rep.end_frame);
    if (slice.length > 0) {
      const angles = slice.map(f => Number(f.tracked_angle)).filter(Number.isFinite);
      if (angles.length > 0) {
        flexAngles.push(Math.min(...angles));
        extendAngles.push(Math.max(...angles));
      }
    }
  }
  if (flexAngles.length === 0) return null;
  const romMin = Math.min(...flexAngles);
  const romMax = Math.max(...extendAngles);
  const meanRom = (romMax - romMin);
  return {
    status: 'approved',
    rom_min: romMin,
    rom_max: romMax,
    rom_mean: meanRom,
    rom_sd: 5
  };
}

export async function runExperimentA({
  recordings = null,
  inputDir = path.resolve(REPO_ROOT, 'research/data/raw'),
  baseResultsDir = path.resolve(REPO_ROOT, 'research/results'),
  trackingConfig = DEFAULT_TRACKING_CONFIG,
  seed = 42
} = {}) {
  const repEngineUrl = pathToFileURL(
    path.resolve(REPO_ROOT, 'frontend/src/cv-engine/repEngine.js')
  ).href;
  const { createRepTracker } = await import(repEngineUrl);

  const recs = recordings || loadRecordingJsons(inputDir);
  const detailRows = [];
  const summaryRows = [];

  for (const mode of ['fixed', 'adaptive']) {
    const yTrueSafe = [];
    const yPredSafe = [];
    const rManList = [];
    const rSysList = [];

    for (const rec of recs) {
      const baseline = mode === 'adaptive' ? deriveBaselineFromRecording(rec) : null;
      const tracker = createRepTracker({
        trackingConfig: rec.tracking_config || trackingConfig,
        thresholdMode: mode,
        baseline,
        k: 2,
        targetReps: 999
      });

      for (const frame of rec.frames || []) {
        if (Number.isFinite(Number(frame.tracked_angle))) {
          tracker.processFrame(Number(frame.tracked_angle), Number(frame.timestamp_ms));
        }
      }

      const summary = tracker.getSummary();
      const manualReps = Number(rec.manual_rep_count ?? rec.reps?.length ?? 0);
      const repAcc = computeRepCountAccuracy(summary.reps, manualReps);

      const expectedSafe = rec.intended_label === 'correct';
      const predictedSafe = summary.reps > 0 && summary.safeRepsCount === summary.reps;
      yTrueSafe.push(expectedSafe);
      yPredSafe.push(predictedSafe);
      rManList.push(manualReps);
      rSysList.push(summary.reps);

      detailRows.push({
        recording_id: rec._id || rec.subject_id || 'rec',
        subject_id: rec.subject_id || '',
        exercise_name: rec.exercise_name || '',
        intended_label: rec.intended_label || '',
        mode,
        manual_rep_count: manualReps,
        system_rep_count: summary.reps,
        safe_reps_count: summary.safeRepsCount,
        form_score: summary.formScore,
        rep_count_accuracy_pct: repAcc
      });
    }

    const cls = computeClassificationMetrics(yTrueSafe, yPredSafe, true);
    const mae = computeMAE(rManList, rSysList);
    const meanRepAcc =
      rManList.length > 0
        ? Number(
            (
              rManList.reduce((acc, rMan, idx) => acc + computeRepCountAccuracy(rSysList[idx], rMan), 0) /
              rManList.length
            ).toFixed(2)
          )
        : 0;

    summaryRows.push({
      mode,
      n_recordings: recs.length,
      mean_rep_accuracy_pct: meanRepAcc,
      mae_reps: mae,
      accuracy: cls.accuracy,
      precision: cls.precision,
      recall: cls.recall,
      f1: cls.f1
    });
  }

  const resultsCsv = rowsToCsv(
    [
      'recording_id',
      'subject_id',
      'exercise_name',
      'intended_label',
      'mode',
      'manual_rep_count',
      'system_rep_count',
      'safe_reps_count',
      'form_score',
      'rep_count_accuracy_pct'
    ],
    detailRows
  );

  const summaryCsv = rowsToCsv(
    ['mode', 'n_recordings', 'mean_rep_accuracy_pct', 'mae_reps', 'accuracy', 'precision', 'recall', 'f1'],
    summaryRows
  );

  const figSvg = renderGroupedBarSvg({
    title: 'Experiment A: Fixed vs Adaptive Thresholds',
    yLabel: 'Percentage (%)',
    groups: summaryRows.map(r => ({
      label: r.mode,
      bars: [
        { name: 'Rep Accuracy %', value: r.mean_rep_accuracy_pct, color: '#2563eb' },
        { name: 'Class Accuracy %', value: Number((r.accuracy * 100).toFixed(2)), color: '#16a34a' },
        { name: 'F1 %', value: Number((r.f1 * 100).toFixed(2)), color: '#ea580c' }
      ]
    }))
  });

  return writeExperimentArtifacts({
    experiment: 'A',
    baseResultsDir,
    config: { inputDir, trackingConfig },
    seed,
    notes: 'Replayed identical recordings in fixed vs adaptive threshold modes.',
    tables: {
      'results_A.csv': resultsCsv,
      'summary_A.csv': summaryCsv
    },
    figures: {
      'fig_A_fixed_vs_adaptive.svg': figSvg
    }
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  runExperimentA().then(res => {
    console.log(`Experiment A complete -> ${res.outDir}`);
  });
}
