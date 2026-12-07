/**
 * Evaluation metrics & experiment artifact writer for PhysioSense research harness.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

export function computeClassificationMetrics(yTrue = [], yPred = [], positiveValue = true) {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;

  const n = Math.min(yTrue.length, yPred.length);
  for (let i = 0; i < n; i++) {
    const t = yTrue[i] === positiveValue;
    const p = yPred[i] === positiveValue;
    if (t && p) tp += 1;
    else if (!t && p) fp += 1;
    else if (!t && !p) tn += 1;
    else fn += 1;
  }

  const accuracy = n > 0 ? (tp + tn) / n : 0;
  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;

  return {
    n,
    tp,
    fp,
    tn,
    fn,
    accuracy: Number(accuracy.toFixed(4)),
    precision: Number(precision.toFixed(4)),
    recall: Number(recall.toFixed(4)),
    f1: Number(f1.toFixed(4))
  };
}

export function computeRepCountAccuracy(rSys, rMan) {
  const sys = Number(rSys) || 0;
  const man = Number(rMan) || 0;
  if (man <= 0) return sys === 0 ? 100 : 0;
  return Number(((1 - Math.abs(sys - man) / man) * 100).toFixed(2));
}

export function computeMAE(yTrue = [], yPred = []) {
  const n = Math.min(yTrue.length, yPred.length);
  if (n === 0) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    sum += Math.abs((Number(yPred[i]) || 0) - (Number(yTrue[i]) || 0));
  }
  return Number((sum / n).toFixed(4));
}

export function computeRobustnessDrop(metricInCondition, metricBaseline) {
  return Number(((Number(metricInCondition) || 0) - (Number(metricBaseline) || 0)).toFixed(4));
}

export function computeSpreadStats(values = []) {
  const valid = (values || []).filter(v => Number.isFinite(Number(v))).map(Number).sort((a, b) => a - b);
  if (valid.length === 0) {
    return { n: 0, mean: 0, sd: 0, min: 0, max: 0, iqr: 0, range: 0 };
  }
  const n = valid.length;
  const mean = valid.reduce((a, b) => a + b, 0) / n;
  const variance = valid.reduce((acc, v) => acc + (v - mean) ** 2, 0) / n;
  const sd = Math.sqrt(variance);
  const q1 = valid[Math.floor((n - 1) * 0.25)];
  const q3 = valid[Math.floor((n - 1) * 0.75)];
  const min = valid[0];
  const max = valid[n - 1];

  return {
    n,
    mean: Number(mean.toFixed(2)),
    sd: Number(sd.toFixed(2)),
    min: Number(min.toFixed(2)),
    max: Number(max.toFixed(2)),
    iqr: Number((q3 - q1).toFixed(2)),
    range: Number((max - min).toFixed(2))
  };
}

export function getGitCommitHash(cwd = process.cwd()) {
  try {
    return execSync('git rev-parse --short HEAD', { cwd, stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return 'unknown';
  }
}

function csvEscape(val) {
  const s = val === null || val === undefined ? '' : String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function rowsToCsv(headers = [], rows = []) {
  const lines = [headers.join(',')];
  for (const row of rows) {
    lines.push(headers.map(h => csvEscape(row[h])).join(','));
  }
  return lines.join('\n') + '\n';
}

export function writeExperimentArtifacts({
  experiment,
  baseResultsDir = path.resolve(process.cwd(), 'research/results'),
  config = {},
  seed = 42,
  notes = '',
  tables = {},
  figures = {}
}) {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outDir = path.join(baseResultsDir, experiment, timestamp);
  fs.mkdirSync(outDir, { recursive: true });

  const commitHash = getGitCommitHash();
  const metadata = {
    experiment,
    timestamp,
    commit_hash: commitHash,
    seed,
    config,
    notes
  };
  fs.writeFileSync(path.join(outDir, 'metadata.json'), JSON.stringify(metadata, null, 2));

  for (const [filename, csvContent] of Object.entries(tables)) {
    fs.writeFileSync(path.join(outDir, filename), csvContent);
  }
  for (const [filename, svgContent] of Object.entries(figures)) {
    fs.writeFileSync(path.join(outDir, filename), svgContent);
  }

  return { outDir, metadata };
}

export function loadRecordingJsons(inputDir) {
  if (!fs.existsSync(inputDir)) return [];
  const files = fs.readdirSync(inputDir).filter(f => f.endsWith('.json'));
  return files.map(f => JSON.parse(fs.readFileSync(path.join(inputDir, f), 'utf8')));
}
