/**
 * Experiment V: Viewpoint consistency (2D vs 3D world-landmark angles) across front, side, 45deg.
 * Note: World landmarks from one camera are model estimates, not measured depth; 3D is not assumed better.
 * Usage: node research/eval/run_experiment_V.js [--input research/data/raw] [--seed 42]
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const EVAL_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(EVAL_DIR, '../..');
import {
  computeSpreadStats,
  loadRecordingJsons,
  rowsToCsv,
  writeExperimentArtifacts
} from './metrics.js';
import { renderGroupedBarSvg } from './svgCharts.js';

const DEFAULT_TRIPLET = [12, 14, 16];

function findJoint(landmarks, id) {
  if (!Array.isArray(landmarks)) return null;
  // Supports both array of {id, x, y, z, visibility} and 33-element indexed arrays
  const byId = landmarks.find(l => l && Number(l.id) === Number(id));
  if (byId) return byId;
  return landmarks[Number(id)] || null;
}

function computePeakAngles2DAnd3D(rec, triplet, calculateAngle, calculateAngle3D) {
  const [iA, iB, iC] = triplet.map(Number);
  const frames = Array.isArray(rec.frames) ? rec.frames : [];
  const peaks2D = [];
  const peaks3D = [];

  for (const rep of rec.reps || []) {
    const slice = frames.filter(f => f.frame_index >= rep.start_frame && f.frame_index <= rep.end_frame);
    const a2d = [];
    const a3d = [];

    for (const f of slice) {
      const p2A = findJoint(f.landmarks_2d, iA);
      const p2B = findJoint(f.landmarks_2d, iB);
      const p2C = findJoint(f.landmarks_2d, iC);
      if (p2A && p2B && p2C) {
        a2d.push(calculateAngle(p2A, p2B, p2C));
      } else if (Number.isFinite(Number(f.tracked_angle))) {
        a2d.push(Number(f.tracked_angle));
      }

      const p3A = findJoint(f.world_landmarks_3d, iA);
      const p3B = findJoint(f.world_landmarks_3d, iB);
      const p3C = findJoint(f.world_landmarks_3d, iC);
      if (p3A && p3B && p3C) {
        a3d.push(calculateAngle3D(p3A, p3B, p3C));
      }
    }

    if (a2d.length > 0) peaks2D.push(Math.min(...a2d));
    if (a3d.length > 0) peaks3D.push(Math.min(...a3d));
  }

  return { peaks2D, peaks3D };
}

export async function runExperimentV({
  recordings = null,
  inputDir = path.resolve(REPO_ROOT, 'research/data/raw'),
  baseResultsDir = path.resolve(REPO_ROOT, 'research/results'),
  triplet = DEFAULT_TRIPLET,
  seed = 42
} = {}) {
  const repEngineUrl = pathToFileURL(
    path.resolve(REPO_ROOT, 'frontend/src/cv-engine/repEngine.js')
  ).href;
  const { calculateAngle, calculateAngle3D } = await import(repEngineUrl);

  const recs = recordings || loadRecordingJsons(inputDir);
  const viewpoints = ['front', 'side', '45deg'];
  const rows = [];

  const all2D = [];
  const all3D = [];

  for (const vp of viewpoints) {
    const vpRecs = recs.filter(r => r.viewpoint === vp);
    const vp2D = [];
    const vp3D = [];

    for (const rec of vpRecs) {
      const t = rec.tracking_config?.landmark_triplet?.map(Number) || triplet;
      const { peaks2D, peaks3D } = computePeakAngles2DAnd3D(rec, t, calculateAngle, calculateAngle3D);
      vp2D.push(...peaks2D);
      vp3D.push(...peaks3D);
    }

    all2D.push(...vp2D);
    all3D.push(...vp3D);

    const s2 = computeSpreadStats(vp2D);
    const s3 = computeSpreadStats(vp3D);

    rows.push({
      viewpoint: vp,
      n_reps: s2.n,
      mean_2d_deg: s2.mean,
      sd_2d_deg: s2.sd,
      iqr_2d_deg: s2.iqr,
      range_2d_deg: s2.range,
      mean_3d_deg: s3.mean,
      sd_3d_deg: s3.sd,
      iqr_3d_deg: s3.iqr,
      range_3d_deg: s3.range
    });
  }

  const agg2 = computeSpreadStats(all2D);
  const agg3 = computeSpreadStats(all3D);
  rows.push({
    viewpoint: 'all_combined',
    n_reps: agg2.n,
    mean_2d_deg: agg2.mean,
    sd_2d_deg: agg2.sd,
    iqr_2d_deg: agg2.iqr,
    range_2d_deg: agg2.range,
    mean_3d_deg: agg3.mean,
    sd_3d_deg: agg3.sd,
    iqr_3d_deg: agg3.iqr,
    range_3d_deg: agg3.range
  });

  const csv = rowsToCsv(
    [
      'viewpoint',
      'n_reps',
      'mean_2d_deg',
      'sd_2d_deg',
      'iqr_2d_deg',
      'range_2d_deg',
      'mean_3d_deg',
      'sd_3d_deg',
      'iqr_3d_deg',
      'range_3d_deg'
    ],
    rows
  );

  const figSvg = renderGroupedBarSvg({
    title: 'Experiment V: Viewpoint Peak-Angle Spread (2D vs 3D Model Estimates)',
    yLabel: 'Peak Angle SD (deg)',
    groups: rows.map(r => ({
      label: r.viewpoint,
      bars: [
        { name: '2D Angle SD (deg)', value: r.sd_2d_deg, color: '#2563eb' },
        { name: '3D World-Landmark SD (deg)', value: r.sd_3d_deg, color: '#7c3aed' }
      ]
    }))
  });

  return writeExperimentArtifacts({
    experiment: 'V',
    baseResultsDir,
    config: { inputDir, triplet },
    seed,
    notes:
      'World landmarks from a single monocular camera are model estimates, not measured physical depth; 3D is not assumed to outperform 2D.',
    tables: {
      'results_V.csv': csv
    },
    figures: {
      'fig_V_2d_vs_3d.svg': figSvg
    }
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  runExperimentV().then(res => {
    console.log(`Experiment V complete -> ${res.outDir}`);
  });
}
