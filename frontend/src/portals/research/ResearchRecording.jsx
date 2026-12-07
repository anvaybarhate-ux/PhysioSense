import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import { useAuth } from '../../context/AuthContext';
import { API_BASE_URL } from '../../config/api';
import { calculateAngle, createRepTracker } from '../../cv-engine/repEngine';
import { createLandmarkSmoother } from '../../cv-engine/filters';
import {
  DEFAULT_MIN_REPS,
  buildCompletenessCsv,
  buildReducedProtocolConditions,
  evaluateProtocolCompleteness
} from './robustnessProtocol';
import { computePercentile } from './videoEvalUtils';

const BODY_JOINTS = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

export default function ResearchRecording() {
  const { token } = useAuth();
  const videoRef = useRef(null);
  const landmarkerRef = useRef(null);
  const smootherRef = useRef(createLandmarkSmoother({ mode: 'ema', emaAlpha: 0.4 }));
  const trackerRef = useRef(null);
  const recordingRef = useRef(false);
  const framesRef = useRef([]);
  const instrRef = useRef({ processingMs: [], latencyMs: [], startMs: 0, totalFrames: 0 });

  const [exercises, setExercises] = useState([]);
  const [recordings, setRecordings] = useState([]);
  const [minReps, setMinReps] = useState(DEFAULT_MIN_REPS);
  const [scopeBySubject, setScopeBySubject] = useState(true);
  const [activeConditionKey, setActiveConditionKey] = useState('');
  const [flaggedKeys, setFlaggedKeys] = useState([]);
  const [recording, setRecording] = useState(false);
  const [frameCount, setFrameCount] = useState(0);
  const [repCount, setRepCount] = useState(0);
  const [savedRecording, setSavedRecording] = useState(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  const [form, setForm] = useState({
    subject_id: 'S01',
    consent: false,
    exercise_id: '',
    intended_label: 'correct',
    viewpoint: 'front',
    lighting: 'normal',
    distance: 'medium',
    background: 'plain',
    occlusion: 'none',
    threshold_mode: 'fixed'
  });

  const loadRecordings = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/research/recordings`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data)) {
        setRecordings(data);
      }
    } catch (err) {
      console.error(err);
    }
  }, [token]);

  useEffect(() => {
    const loadExercises = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/exercises/approved`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const data = await res.json();
        if (res.ok) {
          setExercises(data);
          if (data.length > 0) setForm(prev => ({ ...prev, exercise_id: data[0]._id }));
        }
      } catch (err) {
        console.error(err);
      }
    };
    if (token) {
      loadExercises();
      loadRecordings();
    }
  }, [token, loadRecordings]);

  useEffect(() => {
    let stream;
    let rafId;
    let landmarker;

    const init = async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.12/wasm'
        );
        const modelAssetPath =
          'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
        landmarker = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath, delegate: 'GPU' },
          runningMode: 'VIDEO',
          numPoses: 1
        });
        landmarkerRef.current = landmarker;

        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 640, height: 480, frameRate: { ideal: 30, min: 24 } }
        });
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.addEventListener('loadeddata', () => {
            let lastVideoTime = -1;
            const loop = () => {
              const video = videoRef.current;
              if (video && video.currentTime !== lastVideoTime && landmarkerRef.current) {
                lastVideoTime = video.currentTime;
                const nowMs = performance.now();
                const results = landmarkerRef.current.detectForVideo(video, nowMs);
                const tDetectEnd = performance.now();
                if (recordingRef.current && results.landmarks?.length > 0) {
                  const smoothed = smootherRef.current.smooth(results.landmarks[0], nowMs);
                  const rawWorld = results.worldLandmarks?.[0] || [];
                  const ex = exercises.find(e => e._id === form.exercise_id);
                  if (ex?.tracking_config && trackerRef.current) {
                    const [iA, iB, iC] = ex.tracking_config.landmark_triplet.map(Number);
                    const angle = calculateAngle(smoothed[iA], smoothed[iB], smoothed[iC]);
                    const vis = Math.min(
                      smoothed[iA]?.visibility ?? 0,
                      smoothed[iB]?.visibility ?? 0,
                      smoothed[iC]?.visibility ?? 0
                    );
                    const frameIdx = framesRef.current.length;
                    framesRef.current.push({
                      frame_index: frameIdx,
                      timestamp_ms: Math.round(nowMs),
                      landmarks_2d: BODY_JOINTS.map(idx => ({
                        id: idx,
                        x: Number((smoothed[idx]?.x ?? 0).toFixed(5)),
                        y: Number((smoothed[idx]?.y ?? 0).toFixed(5)),
                        visibility: Number((smoothed[idx]?.visibility ?? 0).toFixed(3))
                      })),
                      world_landmarks_3d: BODY_JOINTS.map(idx => ({
                        id: idx,
                        x: Number((rawWorld[idx]?.x ?? 0).toFixed(5)),
                        y: Number((rawWorld[idx]?.y ?? 0).toFixed(5)),
                        z: Number((rawWorld[idx]?.z ?? 0).toFixed(5)),
                        visibility: Number((rawWorld[idx]?.visibility ?? 0).toFixed(3))
                      })),
                      visibility: Number(vis.toFixed(3)),
                      tracked_angle: Number(angle.toFixed(2))
                    });
                    const resFrame = trackerRef.current.processFrame(angle, nowMs);
                    const tFeedbackEnd = performance.now();
                    instrRef.current.processingMs.push(tFeedbackEnd - tDetectEnd);
                    instrRef.current.latencyMs.push(tFeedbackEnd - nowMs);
                    instrRef.current.totalFrames += 1;
                    setFrameCount(framesRef.current.length);
                    if (resFrame.justCompletedRep) setRepCount(resFrame.reps);
                  }
                }
              }
              rafId = requestAnimationFrame(loop);
            };
            loop();
          });
        }
      } catch (err) {
        setError('Failed to initialize research camera/model.');
        console.error(err);
      }
    };

    init();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (landmarker) landmarker.close();
      if (stream) stream.getTracks().forEach(t => t.stop());
    };
  }, [exercises, form.exercise_id]);

  const startRecording = () => {
    setError('');
    setStatus('');
    if (!form.subject_id.trim()) return setError('Subject ID is required.');
    if (!form.consent) return setError('Subject consent checkbox is required.');
    const ex = exercises.find(e => e._id === form.exercise_id);
    if (!ex) return setError('Select an exercise.');

    smootherRef.current.reset();
    trackerRef.current = createRepTracker({
      trackingConfig: ex.tracking_config,
      thresholdMode: form.threshold_mode,
      targetReps: 100
    });
    framesRef.current = [];
    instrRef.current = { processingMs: [], latencyMs: [], startMs: performance.now(), totalFrames: 0 };
    setFrameCount(0);
    setRepCount(0);
    setSavedRecording(null);
    recordingRef.current = true;
    setRecording(true);
  };

  const stopAndSave = async () => {
    recordingRef.current = false;
    setRecording(false);
    setStatus('Saving recording...');
    setError('');

    const summary = trackerRef.current?.getSummary();
    const elapsedS = Math.max(0.001, (performance.now() - instrRef.current.startMs) / 1000);
    const instrumentation = {
      median_processing_ms: computePercentile(instrRef.current.processingMs, 50),
      p95_processing_ms: computePercentile(instrRef.current.processingMs, 95),
      median_latency_ms: computePercentile(instrRef.current.latencyMs, 50),
      p95_latency_ms: computePercentile(instrRef.current.latencyMs, 95),
      average_fps: Number((instrRef.current.totalFrames / elapsedS).toFixed(2)),
      sample_count: instrRef.current.totalFrames
    };
    const payload = {
      ...form,
      frames: framesRef.current,
      reps: summary?.repPhaseRecords || [],
      instrumentation
    };

    try {
      const res = await fetch(`${API_BASE_URL}/api/research/recordings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || 'Failed to save recording');
      setSavedRecording(data);
      setStatus(`Saved recording ${data._id} (${data.frames?.length || 0} frames, ${data.reps?.length || 0} reps).`);
      if (activeConditionKey) {
        setFlaggedKeys(prev => prev.filter(k => k !== activeConditionKey));
      }
      await loadRecordings();
    } catch (err) {
      setError(err.message);
      setStatus('');
    }
  };

  const downloadJson = () => {
    if (!savedRecording) return;
    const blob = new Blob([JSON.stringify(savedRecording, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `recording-${savedRecording.subject_id}-${savedRecording._id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const protocolConditions = useMemo(() => buildReducedProtocolConditions(), []);
  const checklistRows = useMemo(
    () =>
      evaluateProtocolCompleteness({
        conditions: protocolConditions,
        recordings,
        exerciseId: form.exercise_id,
        subjectId: scopeBySubject ? form.subject_id : '',
        minReps,
        flaggedKeys
      }),
    [protocolConditions, recordings, form.exercise_id, scopeBySubject, form.subject_id, minReps, flaggedKeys]
  );

  const selectCondition = row => {
    setForm(prev => ({
      ...prev,
      viewpoint: row.viewpoint,
      lighting: row.lighting,
      distance: row.distance,
      background: row.background,
      occlusion: row.occlusion
    }));
    setActiveConditionKey(row.key);
    setStatus(`Pre-filled protocol condition: ${row.label} (target >= ${minReps} reps).`);
    setError('');
  };

  const toggleFlagRerecord = key => {
    setFlaggedKeys(prev => (prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]));
  };

  const exportCompletenessCsv = () => {
    const ex = exercises.find(e => e._id === form.exercise_id);
    const csv = buildCompletenessCsv(checklistRows, {
      exerciseId: form.exercise_id,
      exerciseName: ex?.name || '',
      subjectId: scopeBySubject ? form.subject_id : 'ALL'
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeEx = (ex?.name || 'exercise').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    a.download = `completeness-${scopeBySubject ? form.subject_id : 'all'}-${safeEx}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const recordedCount = checklistRows.filter(r => r.status === 'recorded').length;
  const rerecordCount = checklistRows.filter(r => r.status === 'needs_rerecord').length;
  const notRecordedCount = checklistRows.filter(r => r.status === 'not_recorded').length;
  const statusLabels = {
    not_recorded: 'not recorded',
    recorded: 'recorded',
    needs_rerecord: 'needs re-record'
  };

  return (
    <div style={{ padding: '20px' }}>
      <h2>Research Recording Mode (Landmarks &amp; Angles Only — No Video/Audio Stored)</h2>
      {error && <p style={{ color: 'red' }}>Error: {error}</p>}
      {status && <p style={{ color: 'green' }}>{status}</p>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(220px, 320px))', gap: '8px', marginBottom: '12px' }}>
        <label>Subject ID: <input type="text" value={form.subject_id} onChange={e => setForm({ ...form, subject_id: e.target.value })} /></label>
        <label>Exercise:
          <select value={form.exercise_id} onChange={e => setForm({ ...form, exercise_id: e.target.value })}>
            {exercises.map(ex => <option key={ex._id} value={ex._id}>{ex.name}</option>)}
          </select>
        </label>
        <label>Intended Label:
          <select value={form.intended_label} onChange={e => setForm({ ...form, intended_label: e.target.value })}>
            <option value="correct">correct</option>
            <option value="insufficient_rom">insufficient_rom</option>
            <option value="excessive_rom">excessive_rom</option>
            <option value="wrong_alignment">wrong_alignment</option>
            <option value="too_fast">too_fast</option>
            <option value="incomplete_rep">incomplete_rep</option>
            <option value="compensation">compensation</option>
          </select>
        </label>
        <label>Viewpoint:
          <select value={form.viewpoint} onChange={e => setForm({ ...form, viewpoint: e.target.value })}>
            <option value="front">front</option>
            <option value="side">side</option>
            <option value="45deg">45deg</option>
          </select>
        </label>
        <label>Lighting:
          <select value={form.lighting} onChange={e => setForm({ ...form, lighting: e.target.value })}>
            <option value="bright">bright</option>
            <option value="normal">normal</option>
            <option value="low">low</option>
          </select>
        </label>
        <label>Distance:
          <select value={form.distance} onChange={e => setForm({ ...form, distance: e.target.value })}>
            <option value="near">near</option>
            <option value="medium">medium</option>
            <option value="far">far</option>
          </select>
        </label>
        <label>Background:
          <select value={form.background} onChange={e => setForm({ ...form, background: e.target.value })}>
            <option value="plain">plain</option>
            <option value="cluttered">cluttered</option>
          </select>
        </label>
        <label>Occlusion:
          <select value={form.occlusion} onChange={e => setForm({ ...form, occlusion: e.target.value })}>
            <option value="none">none</option>
            <option value="partial">partial</option>
          </select>
        </label>
        <label>Threshold Mode:
          <select value={form.threshold_mode} onChange={e => setForm({ ...form, threshold_mode: e.target.value })}>
            <option value="fixed">fixed</option>
            <option value="adaptive">adaptive</option>
          </select>
        </label>
        <label>
          <input type="checkbox" checked={form.consent} onChange={e => setForm({ ...form, consent: e.target.checked })} />{' '}
          Subject consent confirmed (required)
        </label>
      </div>

      <div style={{ marginBottom: '12px' }}>
        {!recording ? (
          <button type="button" onClick={startRecording}>Start Recording</button>
        ) : (
          <button type="button" onClick={stopAndSave}>Stop &amp; Save Recording</button>
        )}{' '}
        {savedRecording && (
          <button type="button" onClick={downloadJson}>Download JSON</button>
        )}{' '}
        <span>
          Frames: {frameCount} | Reps: {repCount}
          {activeConditionKey ? ` / ${minReps} (active condition: ${activeConditionKey})` : ''}
        </span>
      </div>

      <video ref={videoRef} width={640} height={480} autoPlay playsInline style={{ transform: 'scaleX(-1)' }} />

      <div style={{ marginTop: '20px', borderTop: '1px solid #ccc', paddingTop: '12px' }}>
        <h3>Guided Robustness Protocol Runner (Reduced One-Factor-at-a-Time Design)</h3>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '8px' }}>
          <label>
            Min Reps per Condition:{' '}
            <input
              type="number"
              min={1}
              value={minReps}
              onChange={e => setMinReps(Math.max(1, Number(e.target.value) || DEFAULT_MIN_REPS))}
              style={{ width: '64px' }}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={scopeBySubject}
              onChange={e => setScopeBySubject(e.target.checked)}
            />{' '}
            Scope checklist to Subject ID ({form.subject_id || 'ALL'})
          </label>
          <button type="button" onClick={exportCompletenessCsv}>
            Export Completeness CSV
          </button>
          <span>
            Recorded: {recordedCount}/{checklistRows.length} | Needs Re-record: {rerecordCount} | Not Recorded: {notRecordedCount}
          </span>
        </div>

        <table border="1" cellPadding="6" style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr>
              <th>Condition</th>
              <th>Factor</th>
              <th>Lighting</th>
              <th>Viewpoint</th>
              <th>Distance</th>
              <th>Background</th>
              <th>Occlusion</th>
              <th>Best / Min Reps</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {checklistRows.map(row => (
              <tr key={row.key} style={activeConditionKey === row.key ? { fontWeight: 'bold' } : undefined}>
                <td>{row.label}</td>
                <td>{row.factor}</td>
                <td>{row.lighting}</td>
                <td>{row.viewpoint}</td>
                <td>{row.distance}</td>
                <td>{row.background}</td>
                <td>{row.occlusion}</td>
                <td>{row.best_rep_count} / {row.min_reps}</td>
                <td>{statusLabels[row.status]}</td>
                <td>
                  <button type="button" disabled={recording} onClick={() => selectCondition(row)}>
                    Pre-fill Metadata
                  </button>{' '}
                  <button type="button" onClick={() => toggleFlagRerecord(row.key)}>
                    {flaggedKeys.includes(row.key) ? 'Clear Re-record Flag' : 'Flag Re-record'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
