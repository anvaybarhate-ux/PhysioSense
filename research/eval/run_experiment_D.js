/**
 * Experiment D: Baseline vs changed lighting, viewpoint, distance, background, and occlusion.
 * Computes rep-count accuracy, robustness drop (condition - baseline), and peak-angle spread.
 * Usage: node research/eval/run_experiment_D.js [--input research/data/raw] [--seed 42]
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const EVAL_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(EVAL_DIR, '../..');
import {
  computeMAE,
  computeRepCountAccuracy,
  computeRobustnessDrop,
  computeSpreadStats,
  loadRecordingJsons,
  rowsToCsv,
  writeExperimentArtifacts
} from './metrics.js';
import { renderGroupedBarSvg } from './svgCharts.js';

function classifyCondition(rec) {
  const isBaseline =
    rec.lighting === 'normal' &&
    rec.viewpoint === 'front' &&
    rec.distance === 'medium' &&
    rec.background === 'plain' &&
    rec.occlusion === 'none';
  if (isBaseline) return 'baseline';
  if (rec.lighting !== 'normal') return `lighting:${rec.lighting}`;
  if (rec.viewpoint !== 'front') return `viewpoint:${rec.viewpoint}`;
  if (rec.distance !== 'medium') return `distance:${rec.distance}`;
  if (rec.background !== 'plain') return `background:${rec.background}`;
  if (rec.occlusion !== 'none') return `occlusion:${rec.occlusion}`;
  return 'other';
}

function extractPeakAngles(rec) {
  const peaks = [];
  const frames = Array.isArray(rec.frames) ? rec.frames : [];
  for (const rep of rec.reps || []) {
    if (rep.temporal_features && Number.isFinite(Number(rep.temporal_features.rom))) {
      // Peak flex angle from frames in rep window
      const slice = frames.filter(f => f.frame_index >= rep.start_frame && f.frame_index <= rep.end_frame);
      const angles = slice.map(f => Number(f.tracked_angle)).filter(Number.isFinite);
      if (angles.length > 0) peaks.push(Math.min(...angles));
    } else {
      const slice = frames.filter(f => f.frame_index >= rep.start_frame && f.frame_index <= rep.end_frame);
      const angles = slice.map(f => Number(f.tracked_angle)).filter(Number.isFinite);
      if (angles.length > 0) peaks.push(Math.min(...angles));
    }
  }
  return peaks;
}

export async function runExperimentD({
  recordings = null,
  inputDir = path.resolve(REPO_ROOT, 'research/data/raw'),
  baseResultsDir = path.resolve(REPO_ROOT, 'research/results'),
  seed = 42
} = {}) {
  const recs = recordings || loadRecordingJsons(inputDir);
  const byCondition = new Map();

  for (const rec of recs) {
    const cond = classifyCondition(rec);
    if (!byCondition.has(cond)) byCondition.set(cond, []);
    byCondition.get(cond).push(rec);
  }

  const rawRows = [];
  for (const [condition, condRecs] of byCondition.entries()) {
    const rMan = condRecs.map(r => Number(r.manual_rep_count ?? r.reps?.length ?? 0));
    const rSys = condRecs.map(r => Number(r.reps?.length ?? 0));
    const accs = condRecs.map((_, i) => computeRepCountAccuracy(rSys[i], rMan[i]));
    const meanRepAcc = accs.length > 0 ? Number((accs.reduce((a, b) => a + b, 0) / accs.length).toFixed(2)) : 0;
    const mae = computeMAE(rMan, rSys);
    const peakAngles = condRecs.flatMap(extractPeakAngles);
    const spread = computeSpreadStats(peakAngles);

    rawRows.push({
      condition,
      n_recordings: condRecs.length,
      mean_rep_accuracy_pct: meanRepAcc,
      mae_reps: mae,
      peak_angle_mean: spread.mean,
      peak_angle_sd: spread.sd,
      peak_angle_iqr: spread.iqr,
      peak_angle_range: spread.range
    });
  }

  const baselineRow = rawRows.find(r => r.condition === 'baseline');
  const baselineAcc = baselineRow ? baselineRow.mean_rep_accuracy_pct : 0;

  const rows = rawRows
    .sort((a, b) => (a.condition === 'baseline' ? -1 : b.condition === 'baseline' ? 1 : a.condition.localeCompare(b.condition)))
    .map(r => ({
      ...r,
      robustness_drop_pct: computeRobustnessDrop(r.mean_rep_accuracy_pct, baselineAcc)
    }));

  const csv = rowsToCsv(
    [
      'condition',
      'n_recordings',
      'mean_rep_accuracy_pct',
      'robustness_drop_pct',
      'mae_reps',
      'peak_angle_mean',
      'peak_angle_sd',
      'peak_angle_iqr',
      'peak_angle_range'
    ],
    rows
  );

  const figSvg = renderGroupedBarSvg({
    title: 'Experiment D: Robustness Across Environmental Conditions',
    yLabel: 'Rep Accuracy (%) / Peak SD (deg)',
    groups: rows.map(r => ({
      label: r.condition,
      bars: [
        { name: 'Rep Accuracy %', value: r.mean_rep_accuracy_pct, color: '#2563eb' },
        { name: 'Peak Angle SD (deg)', value: r.peak_angle_sd, color: '#dc2626' }
      ]
    }))
  });

  return writeExperimentArtifacts({
    experiment: 'D',
    baseResultsDir,
    config: { inputDir },
    seed,
    notes: 'Robustness drop = metric_in_condition - metric_baseline.',
    tables: {
      'results_D.csv': csv
    },
    figures: {
      'fig_D_robustness.svg': figSvg
    }
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  runExperimentD().then(res => {
    console.log(`Experiment D complete -> ${res.outDir}`);
  });
}
