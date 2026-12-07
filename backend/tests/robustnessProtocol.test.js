const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

async function loadProtocolModule() {
  const url = pathToFileURL(
    path.resolve(__dirname, '../../frontend/src/portals/research/robustnessProtocol.js')
  ).href;
  return import(url);
}

describe('Guided Robustness Protocol Runner (reduced OFAT design)', () => {
  it('generates 9 deduplicated one-factor-at-a-time conditions around the baseline', async () => {
    const { buildReducedProtocolConditions, BASELINE_CONDITION } = await loadProtocolModule();
    const conditions = buildReducedProtocolConditions();

    assert.equal(conditions.length, 9);
    assert.equal(conditions[0].key, 'baseline');
    assert.equal(conditions[0].lighting, BASELINE_CONDITION.lighting);
    assert.equal(conditions[0].viewpoint, BASELINE_CONDITION.viewpoint);
    assert.equal(conditions[0].distance, BASELINE_CONDITION.distance);
    assert.equal(conditions[0].background, BASELINE_CONDITION.background);
    assert.equal(conditions[0].occlusion, BASELINE_CONDITION.occlusion);

    // Every non-baseline condition differs from baseline in exactly 1 factor
    for (const cond of conditions.slice(1)) {
      const diffs = ['lighting', 'viewpoint', 'distance', 'background', 'occlusion'].filter(
        k => cond[k] !== BASELINE_CONDITION[k]
      );
      assert.equal(diffs.length, 1, `Expected 1 factor diff for ${cond.key}, got ${diffs.join(',')}`);
    }

    // Covers all factor levels without duplicates
    const signatures = new Set(
      conditions.map(c => `${c.lighting}|${c.viewpoint}|${c.distance}|${c.background}|${c.occlusion}`)
    );
    assert.equal(signatures.size, 9);
  });

  it('evaluates not_recorded, recorded (>=10 reps), needs_rerecord (<10 reps or flagged), and scopes by exercise/subject', async () => {
    const { evaluateProtocolCompleteness, DEFAULT_MIN_REPS } = await loadProtocolModule();
    assert.equal(DEFAULT_MIN_REPS, 10);

    const makeReps = n => Array.from({ length: n }, (_, i) => ({ rep_number: i + 1 }));
    const recordings = [
      {
        _id: 'rec-baseline',
        exercise_id: 'ex-1',
        subject_id: 'S01',
        lighting: 'normal',
        viewpoint: 'front',
        distance: 'medium',
        background: 'plain',
        occlusion: 'none',
        reps: makeReps(10),
        created_at: '2026-12-07T10:00:00.000Z'
      },
      {
        _id: 'rec-low-light',
        exercise_id: 'ex-1',
        subject_id: 'S01',
        lighting: 'low',
        viewpoint: 'front',
        distance: 'medium',
        background: 'plain',
        occlusion: 'none',
        reps: makeReps(6),
        created_at: '2026-12-07T10:05:00.000Z'
      },
      {
        _id: 'rec-bright-other-subject',
        exercise_id: 'ex-1',
        subject_id: 'S02',
        lighting: 'bright',
        viewpoint: 'front',
        distance: 'medium',
        background: 'plain',
        occlusion: 'none',
        reps: makeReps(12),
        created_at: '2026-12-07T10:10:00.000Z'
      },
      {
        _id: 'rec-side-complete',
        exercise_id: 'ex-1',
        subject_id: 'S01',
        lighting: 'normal',
        viewpoint: 'side',
        distance: 'medium',
        background: 'plain',
        occlusion: 'none',
        reps: makeReps(11),
        created_at: '2026-12-07T10:15:00.000Z'
      }
    ];

    const rows = evaluateProtocolCompleteness({
      recordings,
      exerciseId: 'ex-1',
      subjectId: 'S01',
      flaggedKeys: ['viewpoint_side']
    });

    const byKey = Object.fromEntries(rows.map(r => [r.key, r]));
    assert.equal(byKey.baseline.status, 'recorded');
    assert.equal(byKey.baseline.best_rep_count, 10);
    assert.equal(byKey.lighting_low.status, 'needs_rerecord');
    assert.equal(byKey.lighting_low.best_rep_count, 6);
    // S02 recording must not count for S01
    assert.equal(byKey.lighting_bright.status, 'not_recorded');
    // Manually flagged condition overrides to needs_rerecord
    assert.equal(byKey.viewpoint_side.status, 'needs_rerecord');
    assert.equal(byKey.occlusion_partial.status, 'not_recorded');
  });

  it('exports a valid completeness report CSV', async () => {
    const { evaluateProtocolCompleteness, buildCompletenessCsv } = await loadProtocolModule();
    const rows = evaluateProtocolCompleteness({
      recordings: [],
      exerciseId: 'ex-1',
      subjectId: 'S01',
      minReps: 10
    });

    const csv = buildCompletenessCsv(rows, {
      exerciseId: 'ex-1',
      exerciseName: 'Knee Flexion, Seated',
      subjectId: 'S01'
    });

    const lines = csv.trim().split('\n');
    assert.equal(lines.length, 10); // header + 9 conditions
    assert.ok(lines[0].startsWith('exercise_id,exercise_name,subject_id,condition_key,'));
    assert.ok(lines[1].includes('"Knee Flexion, Seated"'));
    assert.ok(lines[1].includes(',not_recorded,'));
  });
});
