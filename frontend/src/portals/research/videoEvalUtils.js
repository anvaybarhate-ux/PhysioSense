/**
 * Pure metrics and CSV export utilities for Video File Evaluation Mode.
 * Synthetic runs are excluded from evidence exports by default.
 */

export function computePercentile(values = [], percentile = 50) {
  const valid = (values || []).filter(v => Number.isFinite(Number(v))).map(Number).sort((a, b) => a - b);
  if (valid.length === 0) return 0;
  if (valid.length === 1) return Number(valid[0].toFixed(3));
  const rank = (percentile / 100) * (valid.length - 1);
  const low = Math.floor(rank);
  const high = Math.ceil(rank);
  if (low === high) return Number(valid[low].toFixed(3));
  const weight = rank - low;
  return Number((valid[low] * (1 - weight) + valid[high] * weight).toFixed(3));
}

export function computeRepCountAccuracy(systemRepCount, manualRepCount) {
  const rSys = Number(systemRepCount) || 0;
  const rMan = Number(manualRepCount) || 0;
  if (rMan <= 0) {
    return rSys === 0 ? 100 : 0;
  }
  const acc = (1 - Math.abs(rSys - rMan) / rMan) * 100;
  return Number(acc.toFixed(2));
}

export function computeRunMetrics({
  latenciesMs = [],
  totalFrames = 0,
  validLandmarkFrames = 0,
  clipDurationS = 0,
  systemRepCount = 0,
  manualRepCount = 0
} = {}) {
  const nFrames = Math.max(0, Number(totalFrames) || 0);
  const nValid = Math.max(0, Math.min(nFrames, Number(validLandmarkFrames) || 0));
  const dur = Math.max(0, Number(clipDurationS) || 0);

  return {
    median_latency_ms: computePercentile(latenciesMs, 50),
    p95_latency_ms: computePercentile(latenciesMs, 95),
    average_fps: dur > 0 ? Number((nFrames / dur).toFixed(2)) : 0,
    valid_landmark_pct: nFrames > 0 ? Number(((nValid / nFrames) * 100).toFixed(2)) : 0,
    rep_count_accuracy_pct: computeRepCountAccuracy(systemRepCount, manualRepCount)
  };
}

function csvEscape(val) {
  const str = val === null || val === undefined ? '' : String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildVideoEvalCsv(runs = [], { excludeSynthetic = true } = {}) {
  const headers = [
    'run_id',
    'exercise_id',
    'exercise_name',
    'source',
    'url_or_id',
    'license',
    'clip_start_s',
    'clip_end_s',
    'system_rep_count',
    'manual_rep_count',
    'rep_count_accuracy_pct',
    'median_latency_ms',
    'p95_latency_ms',
    'average_fps',
    'valid_landmark_pct',
    'total_frames',
    'valid_landmark_frames',
    'created_at'
  ];

  const filtered = (runs || []).filter(r => (excludeSynthetic ? r?.source !== 'synthetic' : true));
  const lines = [headers.join(',')];

  for (const run of filtered) {
    lines.push(
      [
        run._id || '',
        run.exercise_id || '',
        run.exercise_name || '',
        run.source || '',
        run.url_or_id || '',
        run.license || '',
        run.clip_start_s ?? 0,
        run.clip_end_s ?? 0,
        run.system_rep_count ?? 0,
        run.manual_rep_count ?? 0,
        run.rep_count_accuracy_pct ?? 0,
        run.median_latency_ms ?? 0,
        run.p95_latency_ms ?? 0,
        run.average_fps ?? 0,
        run.valid_landmark_pct ?? 0,
        run.total_frames ?? 0,
        run.valid_landmark_frames ?? 0,
        run.created_at ? new Date(run.created_at).toISOString() : ''
      ]
        .map(csvEscape)
        .join(',')
    );
  }

  return lines.join('\n') + '\n';
}
