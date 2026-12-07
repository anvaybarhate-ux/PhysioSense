const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');

const User = require('../src/db/User');
const Exercise = require('../src/db/Exercise');
const researchRoutes = require('../src/routes/research');

async function loadEvalModules() {
  const base = path.resolve(__dirname, '../../research/eval');
  const [metrics, expA, expD, expV, tables, synth] = await Promise.all([
    import(pathToFileURL(path.join(base, 'metrics.js')).href),
    import(pathToFileURL(path.join(base, 'run_experiment_A.js')).href),
    import(pathToFileURL(path.join(base, 'run_experiment_D.js')).href),
    import(pathToFileURL(path.join(base, 'run_experiment_V.js')).href),
    import(pathToFileURL(path.join(base, 'make_tables.js')).href),
    import(pathToFileURL(path.resolve(__dirname, '../../research/tests/synthetic_reps.js')).href)
  ]);
  return { ...metrics, ...expA, ...expD, ...expV, ...tables, ...synth };
}

describe('research/eval metrics unit tests', () => {
  it('computes accuracy, precision, recall, F1, rep-count accuracy, MAE, and robustness drop', async () => {
    const {
      computeClassificationMetrics,
      computeRepCountAccuracy,
      computeMAE,
      computeRobustnessDrop
    } = await loadEvalModules();

    const cls = computeClassificationMetrics(
      [true, true, false, false, true],
      [true, false, false, true, true],
      true
    );
    // TP=2, FP=1, TN=1, FN=1 -> acc=0.6, prec=2/3, rec=2/3, f1=2/3
    assert.equal(cls.accuracy, 0.6);
    assert.equal(cls.precision, 0.6667);
    assert.equal(cls.recall, 0.6667);
    assert.equal(cls.f1, 0.6667);

    assert.equal(computeRepCountAccuracy(9, 10), 90);
    assert.equal(computeMAE([10, 10, 8], [9, 10, 10]), 1);
    assert.equal(computeRobustnessDrop(85, 95), -10);
  });
});

describe('Experiments A, D, V and make_tables pipeline (temp dir)', () => {
  it('runs Experiments A, D, V and generates Markdown + LaTeX tables with metadata', async () => {
    const {
      runExperimentA,
      runExperimentD,
      runExperimentV,
      makeTables,
      generateSyntheticRepSequence
    } = await loadEvalModules();

    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'physiosense-eval-'));
    try {
      const seq = generateSyntheticRepSequence({ targetReps: 5, noiseStdDeg: 0 });
      const makeRec = (overrides = {}) => ({
        _id: `rec-${Math.random().toString(36).slice(2, 7)}`,
        subject_id: 'S01',
        exercise_name: 'Bicep Curl',
        intended_label: 'correct',
        viewpoint: 'front',
        lighting: 'normal',
        distance: 'medium',
        background: 'plain',
        occlusion: 'none',
        manual_rep_count: 5,
        frames: seq.frames.map((f, idx) => ({
          frame_index: idx,
          timestamp_ms: f.timestamp_ms,
          landmarks_2d: f.landmarks,
          world_landmarks_3d: f.landmarks,
          tracked_angle: f.ideal_angle
        })),
        reps: Array.from({ length: 5 }, (_, i) => ({
          rep_number: i + 1,
          start_frame: i * 54,
          end_frame: (i + 1) * 54
        })),
        ...overrides
      });

      const recs = [
        makeRec({ viewpoint: 'front', lighting: 'normal' }),
        makeRec({ viewpoint: 'side', lighting: 'normal' }),
        makeRec({ viewpoint: '45deg', lighting: 'normal' }),
        makeRec({ viewpoint: 'front', lighting: 'low' }),
        makeRec({ viewpoint: 'front', occlusion: 'partial' })
      ];

      const resA = await runExperimentA({ recordings: recs, baseResultsDir: tmpRoot, seed: 123 });
      assert.ok(fs.existsSync(path.join(resA.outDir, 'results_A.csv')));
      assert.ok(fs.existsSync(path.join(resA.outDir, 'summary_A.csv')));
      assert.ok(fs.existsSync(path.join(resA.outDir, 'fig_A_fixed_vs_adaptive.svg')));
      assert.equal(resA.metadata.seed, 123);
      assert.ok(resA.metadata.commit_hash);

      const resD = await runExperimentD({ recordings: recs, baseResultsDir: tmpRoot, seed: 123 });
      assert.ok(fs.existsSync(path.join(resD.outDir, 'results_D.csv')));
      assert.ok(fs.existsSync(path.join(resD.outDir, 'fig_D_robustness.svg')));
      const csvD = fs.readFileSync(path.join(resD.outDir, 'results_D.csv'), 'utf8');
      assert.ok(csvD.includes('baseline'));
      assert.ok(csvD.includes('lighting:low'));
      assert.ok(csvD.includes('occlusion:partial'));

      const resV = await runExperimentV({ recordings: recs, baseResultsDir: tmpRoot, seed: 123 });
      assert.ok(fs.existsSync(path.join(resV.outDir, 'results_V.csv')));
      assert.ok(fs.existsSync(path.join(resV.outDir, 'fig_V_2d_vs_3d.svg')));
      assert.ok(resV.metadata.notes.includes('model estimates'));

      const { mdPath, texPath } = makeTables(tmpRoot);
      const md = fs.readFileSync(mdPath, 'utf8');
      const tex = fs.readFileSync(texPath, 'utf8');
      assert.ok(md.includes('Experiment A'));
      assert.ok(md.includes('Experiment D'));
      assert.ok(md.includes('Experiment V'));
      assert.ok(tex.includes('\\begin{table}'));
      assert.ok(tex.includes('\\end{tabular}'));
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});

describe('ResearchRecording instrumentation persistence', () => {
  let mongod;
  let server;
  let baseUrl;
  let researcherToken;
  let exercise;

  before(async () => {
    process.env.JWT_SECRET = 'test-secret-instr';
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());

    const app = express();
    app.use(express.json());
    app.use('/api/research', researchRoutes);

    await new Promise(resolve => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    const researcher = await User.create({
      name: 'Researcher',
      email: 'res-instr@test.com',
      password_hash: 'x',
      role: 'patient',
      researcher: true
    });
    exercise = await Exercise.create({
      name: 'Bicep Curl',
      body_part: 'elbow',
      source: 'library',
      status: 'approved',
      tracking_config: {
        landmark_triplet: ['12', '14', '16'],
        safe_min: 30,
        safe_max: 150,
        phase_low_threshold: 45,
        phase_high_threshold: 135
      }
    });
    researcherToken = jwt.sign({ id: researcher._id, role: 'patient', researcher: true }, process.env.JWT_SECRET);
  });

  after(async () => {
    await new Promise(resolve => server.close(resolve));
    await mongoose.disconnect();
    await mongod.stop();
  });

  it('stores and returns per-session instrumentation (median, p95, average_fps) in recording JSON', async () => {
    const res = await fetch(`${baseUrl}/api/research/recordings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${researcherToken}` },
      body: JSON.stringify({
        subject_id: 'S01',
        consent: true,
        exercise_id: exercise._id,
        intended_label: 'correct',
        viewpoint: 'front',
        lighting: 'normal',
        distance: 'medium',
        background: 'plain',
        occlusion: 'none',
        threshold_mode: 'fixed',
        frames: [],
        reps: [],
        instrumentation: {
          median_processing_ms: 12.4,
          p95_processing_ms: 21.8,
          median_latency_ms: 14.1,
          p95_latency_ms: 24.5,
          average_fps: 29.7,
          sample_count: 300
        }
      })
    });
    assert.equal(res.status, 201);
    const saved = await res.json();
    assert.equal(saved.instrumentation.median_latency_ms, 14.1);
    assert.equal(saved.instrumentation.p95_latency_ms, 24.5);
    assert.equal(saved.instrumentation.average_fps, 29.7);
  });
});
