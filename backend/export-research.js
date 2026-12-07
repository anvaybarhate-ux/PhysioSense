/**
 * Exports all ResearchRecording documents to research/data/raw/ as JSON files
 * plus a flat CSV (reps.csv, one row per rep).
 */
const fs = require('fs');
const path = require('path');

function buildRepCsv(recordings) {
  const header = [
    'recording_id',
    'subject_id',
    'exercise_name',
    'intended_label',
    'viewpoint',
    'lighting',
    'distance',
    'background',
    'occlusion',
    'threshold_mode',
    'rep_number',
    'start_frame',
    'end_frame',
    'start_ext_frame',
    'flex_enter_frame',
    'end_ext_frame'
  ].join(',');

  const rows = [header];
  for (const rec of recordings) {
    for (const rep of rec.reps || []) {
      const pb = rep.phase_boundaries || {};
      rows.push(
        [
          rec._id,
          rec.subject_id,
          `"${(rec.exercise_name || '').replace(/"/g, '""')}"`,
          rec.intended_label,
          rec.viewpoint,
          rec.lighting,
          rec.distance,
          rec.background,
          rec.occlusion,
          rec.threshold_mode,
          rep.rep_number,
          rep.start_frame,
          rep.end_frame,
          pb.start_ext_frame ?? '',
          pb.flex_enter_frame ?? '',
          pb.end_ext_frame ?? ''
        ].join(',')
      );
    }
  }
  return rows.join('\n') + '\n';
}

async function exportAll() {
  require('dotenv').config({ path: path.resolve(__dirname, '.env') });
  const mongoose = require('mongoose');
  const ResearchRecording = require('./src/db/ResearchRecording');

  await mongoose.connect(process.env.MONGODB_URI);
  const outDir = path.resolve(__dirname, '../research/data/raw');
  fs.mkdirSync(outDir, { recursive: true });

  const recordings = await ResearchRecording.find().lean();
  for (const rec of recordings) {
    fs.writeFileSync(
      path.join(outDir, `${rec.subject_id}_${rec._id}.json`),
      JSON.stringify(rec, null, 2)
    );
  }
  fs.writeFileSync(path.join(outDir, 'reps.csv'), buildRepCsv(recordings));
  console.log(`Exported ${recordings.length} recording(s) to ${outDir}`);
  await mongoose.disconnect();
}

if (require.main === module) {
  exportAll().catch(err => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { buildRepCsv };
