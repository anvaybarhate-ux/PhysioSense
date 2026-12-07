import React, { useEffect, useRef, useState } from 'react';
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import { useAuth } from '../../context/AuthContext';
import { API_BASE_URL } from '../../config/api';
import { calculateAngle, createRepTracker } from '../../cv-engine/repEngine';
import { createLandmarkSmoother } from '../../cv-engine/filters';

const BODY_JOINTS = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

export default function ResearchRecording() {
  const { token } = useAuth();
  const videoRef = useRef(null);
  const landmarkerRef = useRef(null);
  const smootherRef = useRef(createLandmarkSmoother({ mode: 'ema', emaAlpha: 0.4 }));
  const trackerRef = useRef(null);
  const recordingRef = useRef(false);
  const framesRef = useRef([]);

  const [exercises, setExercises] = useState([]);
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
    if (token) loadExercises();
  }, [token]);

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
    const payload = {
      ...form,
      frames: framesRef.current,
      reps: summary?.repPhaseRecords || []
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
        <span>Frames: {frameCount} | Reps: {repCount}</span>
      </div>

      <video ref={videoRef} width={640} height={480} autoPlay playsInline style={{ transform: 'scaleX(-1)' }} />
    </div>
  );
}
