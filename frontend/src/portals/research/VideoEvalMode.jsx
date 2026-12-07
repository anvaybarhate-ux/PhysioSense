import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import { useAuth } from '../../context/AuthContext';
import { API_BASE_URL } from '../../config/api';
import { calculateAngle, createRepTracker } from '../../cv-engine/repEngine';
import { createLandmarkSmoother } from '../../cv-engine/filters';
import { buildVideoEvalCsv, computeRunMetrics } from './videoEvalUtils';

const CONNECTIONS = [
  [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 12], [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28]
];
const VISIBILITY_THRESHOLD = 0.5;

export default function VideoEvalMode() {
  const { token } = useAuth();
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const landmarkerRef = useRef(null);
  const smootherRef = useRef(createLandmarkSmoother({ mode: 'one_euro' }));
  const trackerRef = useRef(null);
  const runningRef = useRef(false);
  const objectUrlRef = useRef('');
  const metricsAccRef = useRef({
    latenciesMs: [],
    totalFrames: 0,
    validLandmarkFrames: 0,
    startWallMs: 0
  });

  const [exercises, setExercises] = useState([]);
  const [runs, setRuns] = useState([]);
  const [videoLoaded, setVideoLoaded] = useState(false);
  const [videoDuration, setVideoDuration] = useState(0);
  const [running, setRunning] = useState(false);
  const [repCount, setRepCount] = useState(0);
  const [liveAngle, setLiveAngle] = useState(null);
  const [liveFormSafe, setLiveFormSafe] = useState(true);
  const [lastResult, setLastResult] = useState(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    exercise_id: '',
    source: 'internet',
    url_or_id: '',
    license: 'CC-BY-4.0',
    clip_start_s: 0,
    clip_end_s: 0,
    manual_rep_count: 10
  });

  const loadRuns = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/research/video-evals`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data)) setRuns(data);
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
      loadRuns();
    }
  }, [token, loadRuns]);

  useEffect(() => {
    let cancelled = false;
    let landmarker = null;
    const initModel = async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.12/wasm'
        );
        const modelAssetPath =
          'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
        try {
          landmarker = await PoseLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath, delegate: 'GPU' },
            runningMode: 'VIDEO',
            numPoses: 1
          });
        } catch {
          landmarker = await PoseLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath, delegate: 'CPU' },
            runningMode: 'VIDEO',
            numPoses: 1
          });
        }
        if (cancelled) {
          landmarker.close();
          return;
        }
        landmarkerRef.current = landmarker;
      } catch (err) {
        setError('Failed to initialize PoseLandmarker.');
        console.error(err);
      }
    };
    initModel();
    return () => {
      cancelled = true;
      if (landmarker) landmarker.close();
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
  }, []);

  const handleFileChange = e => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;
    setVideoLoaded(false);
    setLastResult(null);
    setError('');
    setStatus(`Loaded local file "${file.name}" (never uploaded).`);
    if (videoRef.current) {
      videoRef.current.src = url;
      videoRef.current.onloadedmetadata = () => {
        const dur = Number((videoRef.current.duration || 0).toFixed(2));
        setVideoDuration(dur);
        setForm(prev => ({
          ...prev,
          clip_start_s: 0,
          clip_end_s: dur,
          url_or_id: prev.url_or_id || file.name
        }));
        setVideoLoaded(true);
      };
    }
  };

  const finalizeRun = useCallback(() => {
    runningRef.current = false;
    setRunning(false);
    if (videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
    }
    const summary = trackerRef.current?.getSummary();
    const acc = metricsAccRef.current;
    const clipDurationS = Math.max(0.001, (Number(form.clip_end_s) || videoDuration) - (Number(form.clip_start_s) || 0));
    const systemReps = summary?.reps || 0;
    const metrics = computeRunMetrics({
      latenciesMs: acc.latenciesMs,
      totalFrames: acc.totalFrames,
      validLandmarkFrames: acc.validLandmarkFrames,
      clipDurationS,
      systemRepCount: systemReps,
      manualRepCount: form.manual_rep_count
    });
    const ex = exercises.find(e => e._id === form.exercise_id);
    setLastResult({
      exercise_id: form.exercise_id,
      exercise_name: ex?.name || '',
      source: form.source,
      url_or_id: form.url_or_id,
      license: form.license,
      clip_start_s: Number(form.clip_start_s) || 0,
      clip_end_s: Number(form.clip_end_s) || videoDuration,
      system_rep_count: systemReps,
      manual_rep_count: Number(form.manual_rep_count) || 0,
      total_frames: acc.totalFrames,
      valid_landmark_frames: acc.validLandmarkFrames,
      ...metrics
    });
    setStatus(`Evaluation complete: ${systemReps} reps detected (${metrics.rep_count_accuracy_pct}% accuracy).`);
  }, [exercises, form, videoDuration]);

  const startEvaluation = async () => {
    setError('');
    setStatus('');
    const video = videoRef.current;
    const landmarker = landmarkerRef.current;
    const ex = exercises.find(e => e._id === form.exercise_id);
    if (!video || !videoLoaded) return setError('Choose a local video file first.');
    if (!landmarker) return setError('PoseLandmarker model is still loading.');
    if (!ex?.tracking_config) return setError('Select an exercise with tracking_config.');
    if (!form.url_or_id.trim()) return setError('url_or_id is required.');

    const startS = Math.max(0, Number(form.clip_start_s) || 0);
    const endS = Number(form.clip_end_s) > startS ? Number(form.clip_end_s) : videoDuration;

    smootherRef.current.reset();
    trackerRef.current = createRepTracker({
      trackingConfig: ex.tracking_config,
      thresholdMode: 'fixed',
      targetReps: 999
    });
    metricsAccRef.current = {
      latenciesMs: [],
      totalFrames: 0,
      validLandmarkFrames: 0,
      startWallMs: performance.now()
    };
    setRepCount(0);
    setLiveAngle(null);
    setLastResult(null);
    runningRef.current = true;
    setRunning(true);

    video.currentTime = startS;
    await video.play();

    let lastVideoTime = -1;
    const [idxA, idxB, idxC] = ex.tracking_config.landmark_triplet.map(Number);

    const processCurrentFrame = () => {
      if (!runningRef.current) return;
      if (video.ended || video.currentTime >= endS) {
        finalizeRun();
        return;
      }

      if (video.currentTime !== lastVideoTime && video.readyState >= 2) {
        lastVideoTime = video.currentTime;
        const tsMs = Math.round(video.currentTime * 1000);
        const t0 = performance.now();
        const results = landmarker.detectForVideo(video, tsMs);

        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (canvas && ctx) {
          canvas.width = video.videoWidth || 640;
          canvas.height = video.videoHeight || 480;
          ctx.clearRect(0, 0, canvas.width, canvas.height);
        }

        metricsAccRef.current.totalFrames += 1;

        if (results.landmarks && results.landmarks.length > 0) {
          const smoothed = smootherRef.current.smooth(results.landmarks[0], tsMs);
          const vis = Math.min(
            smoothed[idxA]?.visibility ?? 0,
            smoothed[idxB]?.visibility ?? 0,
            smoothed[idxC]?.visibility ?? 0
          );
          if (vis >= VISIBILITY_THRESHOLD) {
            metricsAccRef.current.validLandmarkFrames += 1;
          }

          if (canvas && ctx) {
            ctx.strokeStyle = 'rgba(0, 255, 0, 0.7)';
            ctx.lineWidth = 3;
            for (const [s, e] of CONNECTIONS) {
              const p1 = smoothed[s];
              const p2 = smoothed[e];
              if (p1?.visibility > VISIBILITY_THRESHOLD && p2?.visibility > VISIBILITY_THRESHOLD) {
                ctx.beginPath();
                ctx.moveTo(p1.x * canvas.width, p1.y * canvas.height);
                ctx.lineTo(p2.x * canvas.width, p2.y * canvas.height);
                ctx.stroke();
              }
            }
          }

          const angle = calculateAngle(smoothed[idxA], smoothed[idxB], smoothed[idxC]);
          setLiveAngle(Math.round(angle));
          const frameRes = trackerRef.current.processFrame(angle, tsMs);
          setLiveFormSafe(frameRes.jointSafe);
          if (frameRes.justCompletedRep) setRepCount(frameRes.reps);
        } else {
          smootherRef.current.reset();
        }

        const dtLatency = performance.now() - t0;
        metricsAccRef.current.latenciesMs.push(dtLatency);
      }

      if (typeof video.requestVideoFrameCallback === 'function') {
        video.requestVideoFrameCallback(processCurrentFrame);
      } else {
        requestAnimationFrame(processCurrentFrame);
      }
    };

    if (typeof video.requestVideoFrameCallback === 'function') {
      video.requestVideoFrameCallback(processCurrentFrame);
    } else {
      requestAnimationFrame(processCurrentFrame);
    }
  };

  const saveRun = async () => {
    if (!lastResult) return;
    setError('');
    setStatus('Saving evaluation result...');
    try {
      const res = await fetch(`${API_BASE_URL}/api/research/video-evals`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(lastResult)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || 'Failed to save run');
      setStatus(`Saved evaluation run ${data._id}.`);
      await loadRuns();
    } catch (err) {
      setError(err.message);
      setStatus('');
    }
  };

  const exportCsv = () => {
    const csv = buildVideoEvalCsv(runs, { excludeSynthetic: true });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'video_eval.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ padding: '20px' }}>
      <h2>Video File Evaluation Mode (Research Only — Local Video Never Uploaded)</h2>
      {error && <p style={{ color: 'red' }}>Error: {error}</p>}
      {status && <p style={{ color: 'green' }}>{status}</p>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(220px, 340px))', gap: '8px', marginBottom: '12px' }}>
        <label>
          Local Video File: <input type="file" accept="video/*" onChange={handleFileChange} />
        </label>
        <label>
          Exercise:{' '}
          <select value={form.exercise_id} onChange={e => setForm({ ...form, exercise_id: e.target.value })}>
            {exercises.map(ex => <option key={ex._id} value={ex._id}>{ex.name}</option>)}
          </select>
        </label>
        <label>
          Source:{' '}
          <select value={form.source} onChange={e => setForm({ ...form, source: e.target.value })}>
            <option value="internet">internet</option>
            <option value="synthetic">synthetic (tests only)</option>
          </select>
        </label>
        <label>
          URL or ID: <input type="text" value={form.url_or_id} onChange={e => setForm({ ...form, url_or_id: e.target.value })} />
        </label>
        <label>
          License: <input type="text" value={form.license} onChange={e => setForm({ ...form, license: e.target.value })} />
        </label>
        <label>
          Manual Rep Count (R_man):{' '}
          <input type="number" min={0} value={form.manual_rep_count} onChange={e => setForm({ ...form, manual_rep_count: Number(e.target.value) })} />
        </label>
        <label>
          Clip Start (s):{' '}
          <input type="number" min={0} step="0.1" value={form.clip_start_s} onChange={e => setForm({ ...form, clip_start_s: Number(e.target.value) })} />
        </label>
        <label>
          Clip End (s):{' '}
          <input type="number" min={0} step="0.1" value={form.clip_end_s} onChange={e => setForm({ ...form, clip_end_s: Number(e.target.value) })} />
        </label>
      </div>

      <div style={{ marginBottom: '12px' }}>
        {!running ? (
          <button type="button" onClick={startEvaluation} disabled={!videoLoaded}>Run Video Evaluation</button>
        ) : (
          <button type="button" onClick={finalizeRun}>Stop Evaluation</button>
        )}{' '}
        {lastResult && <button type="button" onClick={saveRun}>Save Evaluation JSON</button>}{' '}
        <button type="button" onClick={exportCsv}>Export video_eval.csv</button>{' '}
        <span>
          Reps: <strong>{repCount}</strong> | Angle: <strong>{liveAngle ?? '--'}°</strong> | Form: <strong>{liveFormSafe ? 'Safe' : 'Adjust'}</strong>
        </span>
      </div>

      <div style={{ position: 'relative', width: '640px', maxWidth: '100%' }}>
        <video ref={videoRef} width={640} height={480} playsInline muted style={{ display: 'block', background: '#000' }} />
        <canvas ref={canvasRef} width={640} height={480} style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', pointerEvents: 'none' }} />
      </div>

      {lastResult && (
        <div style={{ marginTop: '12px', padding: '10px', border: '1px solid #ccc' }}>
          <strong>Latest Run Summary:</strong>{' '}
          System Reps: {lastResult.system_rep_count} | Manual Reps: {lastResult.manual_rep_count} |{' '}
          Accuracy: {lastResult.rep_count_accuracy_pct}% | Median Latency: {lastResult.median_latency_ms} ms |{' '}
          p95 Latency: {lastResult.p95_latency_ms} ms | Avg FPS: {lastResult.average_fps} |{' '}
          Valid Landmarks: {lastResult.valid_landmark_pct}%
        </div>
      )}

      <div style={{ marginTop: '16px' }}>
        <h3>Saved Video Evaluation Runs ({runs.length})</h3>
        <table border="1" cellPadding="6" style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr>
              <th>Exercise</th>
              <th>Source</th>
              <th>URL / ID</th>
              <th>Clip (s)</th>
              <th>R_sys / R_man</th>
              <th>Accuracy (%)</th>
              <th>Median / p95 (ms)</th>
              <th>Avg FPS</th>
              <th>Valid Landmarks (%)</th>
            </tr>
          </thead>
          <tbody>
            {runs.map(r => (
              <tr key={r._id}>
                <td>{r.exercise_name}</td>
                <td>{r.source}</td>
                <td>{r.url_or_id}</td>
                <td>{r.clip_start_s}–{r.clip_end_s}</td>
                <td>{r.system_rep_count} / {r.manual_rep_count}</td>
                <td>{r.rep_count_accuracy_pct}%</td>
                <td>{r.median_latency_ms} / {r.p95_latency_ms}</td>
                <td>{r.average_fps}</td>
                <td>{r.valid_landmark_pct}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
