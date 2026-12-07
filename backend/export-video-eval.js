/**
 * Exports all non-synthetic VideoEvalRun documents to research/results/video_eval.csv.
 */
const fs = require('fs');
const path = require('path');

function csvEscape(val) {
  const str = val === null || val === undefined ? '' : String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildVideoEvalCsv(runs = []) {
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

  // Synthetic results are for tests only and never reported as evidence
  const filtered = (runs || []).filter(r => r && r.source !== 'synthetic');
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

async function exportAll() {
  require('dotenv').config({ path: path.resolve(__dirname, '.env') });
  const mongoose = require('mongoose');
  const VideoEvalRun = require('./src/db/VideoEvalRun');

  await mongoose.connect(process.env.MONGODB_URI);
  const outDir = path.resolve(__dirname, '../research/results');
  fs.mkdirSync(outDir, { recursive: true });

  const runs = await VideoEvalRun.find({ source: { $ne: 'synthetic' } })
    .sort({ created_at: 1 })
    .lean();
  const outFile = path.join(outDir, 'video_eval.csv');
  fs.writeFileSync(outFile, buildVideoEvalCsv(runs));
  console.log(`Exported ${runs.length} video eval run(s) to ${outFile}`);
  await mongoose.disconnect();
}

if (require.main === module) {
  exportAll().catch(err => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { buildVideoEvalCsv };
