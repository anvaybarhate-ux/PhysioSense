/**
 * Pure Guided Robustness Protocol Runner logic (no React / DOM dependencies).
 * Implements a one-factor-at-a-time (OFAT) reduced design around the baseline:
 *   lighting: normal, viewpoint: front, distance: medium, background: plain, occlusion: none
 */

export const DEFAULT_MIN_REPS = 10;

export const BASELINE_CONDITION = {
  lighting: 'normal',
  viewpoint: 'front',
  distance: 'medium',
  background: 'plain',
  occlusion: 'none'
};

const FACTOR_LEVELS = [
  { factor: 'lighting', values: ['normal', 'bright', 'low'] },
  { factor: 'viewpoint', values: ['front', 'side', '45deg'] },
  { factor: 'distance', values: ['medium', 'near', 'far'] },
  { factor: 'background', values: ['plain', 'cluttered'] },
  { factor: 'occlusion', values: ['none', 'partial'] }
];

/**
 * Generates deduplicated one-factor-at-a-time conditions around BASELINE_CONDITION.
 * Covers lighting x3, viewpoint x3, distance x3, background x2, occlusion x2
 * minus duplicate baseline entries -> 9 unique conditions.
 */
export function buildReducedProtocolConditions() {
  const seen = new Set();
  const conditions = [];

  const addCondition = (factor, label, overrides = {}) => {
    const cond = { ...BASELINE_CONDITION, ...overrides };
    const signature = `${cond.lighting}|${cond.viewpoint}|${cond.distance}|${cond.background}|${cond.occlusion}`;
    if (seen.has(signature)) return;
    seen.add(signature);
    conditions.push({
      key: factor === 'baseline' ? 'baseline' : `${factor}_${cond[factor]}`,
      factor,
      label,
      ...cond
    });
  };

  addCondition('baseline', 'Baseline (normal / front / medium / plain / none)');

  for (const { factor, values } of FACTOR_LEVELS) {
    for (const value of values) {
      addCondition(factor, `${factor}: ${value}`, { [factor]: value });
    }
  }

  return conditions;
}

export function conditionMatchesRecording(condition, recording) {
  if (!condition || !recording) return false;
  return (
    recording.lighting === condition.lighting &&
    recording.viewpoint === condition.viewpoint &&
    recording.distance === condition.distance &&
    recording.background === condition.background &&
    recording.occlusion === condition.occlusion
  );
}

/**
 * Evaluates per-condition recording status from existing ResearchRecording documents.
 * Statuses: 'not_recorded' | 'recorded' | 'needs_rerecord'
 */
export function evaluateProtocolCompleteness({
  conditions = buildReducedProtocolConditions(),
  recordings = [],
  exerciseId = '',
  subjectId = '',
  minReps = DEFAULT_MIN_REPS,
  flaggedKeys = []
}) {
  const threshold = Number.isFinite(Number(minReps)) && Number(minReps) > 0 ? Number(minReps) : DEFAULT_MIN_REPS;
  const flaggedSet = new Set(flaggedKeys || []);
  const normalizedSubject = typeof subjectId === 'string' ? subjectId.trim() : '';

  const scopedRecordings = (recordings || []).filter(rec => {
    if (exerciseId && String(rec.exercise_id) !== String(exerciseId)) return false;
    if (normalizedSubject && rec.subject_id !== normalizedSubject) return false;
    return true;
  });

  return conditions.map(cond => {
    const matches = scopedRecordings
      .filter(rec => conditionMatchesRecording(cond, rec))
      .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());

    const repCounts = matches.map(m => (Array.isArray(m.reps) ? m.reps.length : 0));
    const bestRepCount = repCounts.length > 0 ? Math.max(...repCounts) : 0;
    const latest = matches[0] || null;
    const latestRepCount = latest && Array.isArray(latest.reps) ? latest.reps.length : 0;

    let status = 'not_recorded';
    if (flaggedSet.has(cond.key)) {
      status = 'needs_rerecord';
    } else if (matches.length > 0) {
      status = bestRepCount >= threshold ? 'recorded' : 'needs_rerecord';
    }

    return {
      ...cond,
      status,
      min_reps: threshold,
      recording_count: matches.length,
      best_rep_count: bestRepCount,
      latest_rep_count: latestRepCount,
      latest_recording_id: latest?._id ? String(latest._id) : '',
      latest_created_at: latest?.created_at ? new Date(latest.created_at).toISOString() : ''
    };
  });
}

function csvEscape(val) {
  const str = val === null || val === undefined ? '' : String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCompletenessCsv(rows = [], { exerciseId = '', exerciseName = '', subjectId = '' } = {}) {
  const headers = [
    'exercise_id',
    'exercise_name',
    'subject_id',
    'condition_key',
    'factor',
    'condition_label',
    'lighting',
    'viewpoint',
    'distance',
    'background',
    'occlusion',
    'min_reps',
    'best_rep_count',
    'recording_count',
    'status',
    'latest_recording_id',
    'latest_created_at'
  ];

  const lines = [headers.join(',')];
  for (const row of rows) {
    lines.push(
      [
        exerciseId,
        exerciseName,
        subjectId || 'ALL',
        row.key,
        row.factor,
        row.label,
        row.lighting,
        row.viewpoint,
        row.distance,
        row.background,
        row.occlusion,
        row.min_reps,
        row.best_rep_count,
        row.recording_count,
        row.status,
        row.latest_recording_id,
        row.latest_created_at
      ]
        .map(csvEscape)
        .join(',')
    );
  }
  return lines.join('\n');
}
