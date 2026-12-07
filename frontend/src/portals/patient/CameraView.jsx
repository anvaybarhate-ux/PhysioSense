import React, { useEffect, useRef, useState } from 'react';
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import { useAuth } from '../../context/AuthContext';
import { API_BASE_URL } from '../../config/api';
import {
  CALIBRATION_TARGET_REPS,
  LOW_LIGHT_WARN_MS,
  READINESS_HOLD_MS,
  READINESS_VISIBILITY_MIN,
  calculateAngle,
  calculateAngle3D,
  checkFrameUsability,
  classifyConfidenceLevel,
  computeEffectiveSafeRange,
  computeFrameTripletConfidence,
  createRepTracker,
  getFailedCriterionMessages
} from '../../cv-engine/repEngine';
import { createLandmarkSmoother } from '../../cv-engine/filters';
import { createVoiceCoach } from '../../voice/voiceCoach';

const BODY_JOINTS = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
const VISIBILITY_THRESHOLD = 0.6;
const EMA_ALPHA = 0.4;
const TARGET_REPS = 10;

const CONNECTIONS = [
  [11, 12], [23, 24], [11, 23], [12, 24],
  [11, 13], [13, 15], [12, 14], [14, 16],
  [23, 25], [25, 27], [24, 26], [26, 28],
  [0, 11], [0, 12]
];

export default function CameraView({ selfGuidedExercise = null } = {}) {
  const { token } = useAuth();

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const [errorMsg, setErrorMsg] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  const [exercises, setExercises] = useState([]);
  const [selectedExerciseId, setSelectedExerciseId] = useState('');

  const [reps, setReps] = useState(0);
  const [setComplete, setSetComplete] = useState(false);
  const [sessionStatus, setSessionStatus] = useState(null);
  const [sessionBreakdown, setSessionBreakdown] = useState(null);

  const [thresholdMode, setThresholdMode] = useState('fixed'); // 'fixed' | 'adaptive'
  const [approvedBaseline, setApprovedBaseline] = useState(null);
  const [baselineStatusMsg, setBaselineStatusMsg] = useState('');
  const [isCalibration, setIsCalibration] = useState(false);
  const [calibrationStatus, setCalibrationStatus] = useState('');
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [voiceCueText, setVoiceCueText] = useState('');
  const [smoothingMode, setSmoothingMode] = useState('ema'); // 'ema' | 'one_euro'
  const [poseModel, setPoseModel] = useState('lite'); // 'lite' | 'full'
  const [angleSpace, setAngleSpace] = useState('2d'); // '2d' | '3d'
  const [fpsDisplay, setFpsDisplay] = useState(0);
  const [slowDevice, setSlowDevice] = useState(false);
  const [framingWarning, setFramingWarning] = useState('');
  const [readinessMsg, setReadinessMsg] = useState('Hold steady in frame to begin...');
  const [isReady, setIsReady] = useState(false);
  const [benchmarkResult, setBenchmarkResult] = useState('');

  const painRatingRef = useRef(null);
  const smoother2DRef = useRef(createLandmarkSmoother({ mode: 'ema', emaAlpha: EMA_ALPHA }));
  const smoother3DRef = useRef(createLandmarkSmoother({ mode: 'ema', emaAlpha: EMA_ALPHA }));
  const poseLandmarkerRef = useRef(null);
  const angleSpaceRef = useRef('2d');
  const isReadyRef = useRef(false);
  const readySinceRef = useRef(null);
  const lowVisSinceRef = useRef(null);
  const lowFpsSinceRef = useRef(null);
  const voiceCoachRef = useRef(null);
  if (!voiceCoachRef.current) {
    voiceCoachRef.current = createVoiceCoach({
      onCueText: (text) => setVoiceCueText(text)
    });
  }
  const voiceAvailable = voiceCoachRef.current.isAvailable();

  // Tracking refs
  const jointSafeRef = useRef(true);
  const repsRef = useRef(0);
  const trackerRef = useRef(null);
  const statusTextRef = useRef(null);
  const confidenceTextRef = useRef(null);
  const isCalibrationRef = useRef(false);
  const calibrationSubmittedRef = useRef(false);

  // Store selected exercise ref to access inside requestAnimationFrame closure
  const selectedExRef = useRef(null);
  useEffect(() => {
    const ex = exercises.find(e => e._id === selectedExerciseId) || null;
    selectedExRef.current = ex;

    repsRef.current = 0;
    setReps(0);
    setSetComplete(false);
    setSessionStatus(null);
    setSessionBreakdown(null);
    setCalibrationStatus('');
    jointSafeRef.current = true;
    calibrationSubmittedRef.current = false;

    if (ex && ex.tracking_config) {
      trackerRef.current = createRepTracker({
        trackingConfig: ex.tracking_config,
        thresholdMode,
        baseline: approvedBaseline,
        targetReps: isCalibration ? CALIBRATION_TARGET_REPS : TARGET_REPS,
        isCalibration
      });
    } else {
      trackerRef.current = null;
    }
    isCalibrationRef.current = isCalibration;
    isReadyRef.current = false;
    readySinceRef.current = null;
    lowVisSinceRef.current = null;
    setIsReady(false);
    setReadinessMsg('Hold steady in frame to begin...');
    setFramingWarning('');
  }, [selectedExerciseId, exercises, thresholdMode, approvedBaseline, isCalibration]);

  useEffect(() => {
    smoother2DRef.current = createLandmarkSmoother({ mode: smoothingMode, emaAlpha: EMA_ALPHA });
    smoother3DRef.current = createLandmarkSmoother({ mode: smoothingMode, emaAlpha: EMA_ALPHA });
  }, [smoothingMode]);

  useEffect(() => {
    angleSpaceRef.current = angleSpace;
  }, [angleSpace]);

  // Fetch patient baseline status for the selected exercise (skipped in self-guided mode)
  useEffect(() => {
    if (selfGuidedExercise) {
      setApprovedBaseline(null);
      setThresholdMode('fixed');
      setIsCalibration(false);
      setBaselineStatusMsg('');
      return;
    }
    const loadBaselines = async () => {
      if (!token || !selectedExerciseId) return;
      try {
        const res = await fetch(`${API_BASE_URL}/api/patient/baselines?exerciseId=${selectedExerciseId}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (!res.ok) return;
        const data = await res.json();
        setApprovedBaseline(data.approvedBaseline || null);
        if (!data.approvedBaseline) {
          setThresholdMode('fixed');
        }
        if (data.baselines.length === 0 && !data.hasPriorSession) {
          setIsCalibration(true);
          setBaselineStatusMsg('');
        } else {
          setIsCalibration(false);
          const latest = data.baselines[0];
          if (latest?.status === 'pending') {
            setBaselineStatusMsg('Calibration baseline pending doctor review (running in fixed mode).');
          } else if (latest?.status === 'approved') {
            setBaselineStatusMsg('Approved baseline available (adaptive mode unlocked).');
          } else if (latest?.status === 'rejected') {
            setBaselineStatusMsg('Previous baseline was rejected (running in fixed mode).');
          } else {
            setBaselineStatusMsg('');
          }
        }
      } catch (e) {
        console.error('Failed to fetch baselines', e);
      }
    };
    loadBaselines();
  }, [token, selectedExerciseId, selfGuidedExercise]);

  const [activePlan, setActivePlan] = useState(null);
  const [noPlanMsg, setNoPlanMsg] = useState(false);

  // Load active plan on mount (or use selfGuidedExercise directly)
  useEffect(() => {
    if (selfGuidedExercise) {
      setActivePlan(null);
      setNoPlanMsg(false);
      setExercises([selfGuidedExercise]);
      setSelectedExerciseId(selfGuidedExercise._id);
      return;
    }
    const loadPlan = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/patient/plan`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) {
          const plan = await res.json();
          setActivePlan(plan);
          // plan.items contains { exercise_id, sets, reps, frequency, injury_profile, effective_limits }
          const planExercises = plan.items.map(item => {
            const ex = item.exercise_id;
            const eff = item.effective_limits;
            if (!eff) return ex;
            return {
              ...ex,
              injury_profile: eff.injury_profile || item.injury_profile || 'none',
              tracking_config: {
                ...ex.tracking_config,
                safe_min: eff.safe_min ?? ex.tracking_config?.safe_min,
                safe_max: eff.safe_max ?? ex.tracking_config?.safe_max,
                min_rep_duration_ms: eff.min_rep_duration_ms ?? ex.tracking_config?.min_rep_duration_ms
              }
            };
          });
          setExercises(planExercises);
          if (planExercises.length > 0) setSelectedExerciseId(planExercises[0]._id);
        } else if (res.status === 404) {
          setNoPlanMsg(true);
        }
      } catch (e) {
        console.error("Failed to fetch plan", e);
      }
    };
    if (token || selfGuidedExercise) loadPlan();
  }, [token, selfGuidedExercise]);

  useEffect(() => {
    let poseLandmarker;
    let requestAnimationFrameId;
    let stream;
    let cancelled = false;

    const initializeCameraAndModel = async () => {
      setIsLoading(true);
      setErrorMsg(null);
      try {
        const vision = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.12/wasm'
        );
        const modelFile = poseModel === 'full' ? 'pose_landmarker_full' : 'pose_landmarker_lite';
        const modelAssetPath = `https://storage.googleapis.com/mediapipe-models/pose_landmarker/${modelFile}/float16/1/${modelFile}.task`;

        try {
          poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath, delegate: 'GPU' },
            runningMode: 'VIDEO',
            numPoses: 1
          });
        } catch (gpuError) {
          console.warn('GPU delegate failed, falling back to CPU', gpuError);
          poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath, delegate: 'CPU' },
            runningMode: 'VIDEO',
            numPoses: 1
          });
        }

        if (cancelled) {
          poseLandmarker.close();
          return;
        }
        poseLandmarkerRef.current = poseLandmarker;

        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 640, height: 480, frameRate: { ideal: 30, min: 24 } }
        });
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.addEventListener('loadeddata', predictWebcam);
        }
        setIsLoading(false);
      } catch (err) {
        console.error(err);
        setIsLoading(false);
        setErrorMsg('Failed to initialize camera or model.');
      }
    };

    const predictWebcam = async () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || !poseLandmarker) return;

      const canvasCtx = canvas.getContext('2d');
      const dpr = window.devicePixelRatio || 1;
      canvas.width = video.videoWidth * dpr;
      canvas.height = video.videoHeight * dpr;
      canvasCtx.scale(dpr, dpr);
      const width = video.videoWidth;
      const height = video.videoHeight;

      let lastVideoTime = -1;
      let lastFrameTs = performance.now();
      let emaFps = 30;
      let lastFpsUiTs = 0;

      const renderLoop = () => {
        if (!video || video.currentTime === lastVideoTime) {
          requestAnimationFrameId = requestAnimationFrame(renderLoop);
          return;
        }
        lastVideoTime = video.currentTime;

        const nowMs = performance.now();
        const dtMs = Math.max(1, nowMs - lastFrameTs);
        lastFrameTs = nowMs;
        emaFps = 0.85 * emaFps + 0.15 * (1000 / dtMs);
        if (nowMs - lastFpsUiTs > 500) {
          lastFpsUiTs = nowMs;
          setFpsDisplay(Number(emaFps.toFixed(1)));
          if (emaFps < 20) {
            if (!lowFpsSinceRef.current) lowFpsSinceRef.current = nowMs;
            if (nowMs - lowFpsSinceRef.current >= 2000) setSlowDevice(true);
          } else {
            lowFpsSinceRef.current = null;
            setSlowDevice(false);
          }
        }

        try {
          const results = poseLandmarker.detectForVideo(video, nowMs);
          canvasCtx.clearRect(0, 0, width, height);

          if (results.landmarks && results.landmarks.length > 0) {
            const smoothed = smoother2DRef.current.smooth(results.landmarks[0], nowMs);
            const smoothedWorld =
              results.worldLandmarks && results.worldLandmarks.length > 0
                ? smoother3DRef.current.smooth(results.worldLandmarks[0], nowMs)
                : null;

            // DRAW CONNECTIONS
            canvasCtx.strokeStyle = 'rgba(0, 255, 0, 0.6)';
            canvasCtx.lineWidth = 3;
            canvasCtx.lineCap = 'round';
            canvasCtx.lineJoin = 'round';
            for (const [startIdx, endIdx] of CONNECTIONS) {
              const start = smoothed[startIdx];
              const end = smoothed[endIdx];
              if (start.visibility > VISIBILITY_THRESHOLD && end.visibility > VISIBILITY_THRESHOLD) {
                canvasCtx.beginPath();
                canvasCtx.moveTo(start.x * width, start.y * height);
                canvasCtx.lineTo(end.x * width, end.y * height);
                canvasCtx.stroke();
              }
            }

            // WORKSTREAM A: Dynamic Tracking Configuration
            const ex = selectedExRef.current;
            const tracker = trackerRef.current;
            if (ex && ex.tracking_config && tracker) {
              const cfg = ex.tracking_config;
              const [idxA, idxB, idxC] = cfg.landmark_triplet.map(Number);

              const framing = checkFrameUsability(smoothed, cfg);
              const frameConfidence = computeFrameTripletConfidence(results.landmarks[0], cfg.landmark_triplet);
              let jointAngle = null;
              let rawAngle = null;
              let secondaryAngle = null;

              const use3D = angleSpaceRef.current === '3d' && smoothedWorld;
              const rawSrc = use3D ? results.worldLandmarks[0] : results.landmarks[0];
              const src = use3D ? smoothedWorld : smoothed;
              const angleFn = use3D ? calculateAngle3D : calculateAngle;

              if (rawSrc && rawSrc[idxA] && rawSrc[idxB] && rawSrc[idxC]) {
                rawAngle = angleFn(rawSrc[idxA], rawSrc[idxB], rawSrc[idxC]);
              }

              if (!framing.usable) {
                setFramingWarning(`Move back, keep your ${framing.missingJoints.join(', ')} in frame`);
                tracker.abortCurrentRep?.();
                readySinceRef.current = null;
              } else {
                setFramingWarning('');

                // Readiness check: 1s of usable landmarks with visibility >= 0.7
                if (!isReadyRef.current) {
                  if (framing.avgVisibility >= READINESS_VISIBILITY_MIN) {
                    lowVisSinceRef.current = null;
                    if (!readySinceRef.current) readySinceRef.current = nowMs;
                    if (nowMs - readySinceRef.current >= READINESS_HOLD_MS) {
                      isReadyRef.current = true;
                      setIsReady(true);
                      setReadinessMsg('');
                    } else {
                      setReadinessMsg('Hold steady in frame...');
                    }
                  } else {
                    readySinceRef.current = null;
                    if (!lowVisSinceRef.current) lowVisSinceRef.current = nowMs;
                    if (nowMs - lowVisSinceRef.current >= LOW_LIGHT_WARN_MS) {
                      setReadinessMsg('Low visibility, face a light source');
                    }
                  }
                }

                jointAngle = angleFn(src[idxA], src[idxB], src[idxC]);
                if (cfg.secondary_check?.landmark_triplet?.length === 3) {
                  const [sA, sB, sC] = cfg.secondary_check.landmark_triplet.map(Number);
                  secondaryAngle = angleFn(src[sA], src[sB], src[sC]);
                }
              }

              if (confidenceTextRef.current) {
                const jitterDeg = rawAngle !== null && jointAngle !== null ? Math.abs(rawAngle - jointAngle) : 0;
                const confInfo = classifyConfidenceLevel(frameConfidence, jitterDeg);
                confidenceTextRef.current.innerText = `Tracking: ${confInfo.level} — ${confInfo.tip}`;
                confidenceTextRef.current.style.color =
                  confInfo.level === 'Good' ? 'green' : confInfo.level === 'Fair' ? 'orange' : 'red';
              }

              if (isReadyRef.current) {
                const frameRes = tracker.processFrame(jointAngle, nowMs, secondaryAngle, {
                  frameConfidence,
                  rawAngle
                });
                jointSafeRef.current = frameRes.jointSafe;

                if (!isCalibrationRef.current && !frameRes.jointSafe && jointAngle !== null) {
                  voiceCoachRef.current?.onUnsafeAngle({
                    angle: jointAngle,
                    safeMin: frameRes.effectiveRange.safe_min,
                    safeMax: frameRes.effectiveRange.safe_max,
                    trackingConfig: cfg
                  });
                }

                if (frameRes.justCompletedRep) {
                  repsRef.current = frameRes.reps;
                  setReps(frameRes.reps);
                  if (frameRes.setComplete) {
                    if (isCalibrationRef.current && !calibrationSubmittedRef.current) {
                      calibrationSubmittedRef.current = true;
                      const summary = tracker.getSummary();
                      submitCalibration(ex._id, summary.calibrationReps);
                    } else if (!isCalibrationRef.current) {
                      voiceCoachRef.current?.onSetComplete();
                      const summary = tracker.getSummary();
                      setSessionBreakdown(summary.assessmentBreakdown);
                      setSetComplete(true);
                    }
                  } else if (!isCalibrationRef.current) {
                    voiceCoachRef.current?.onRepCounted(frameRes.reps);
                  }
                }
              }

              // DRAW JOINTS
              for (const idx of BODY_JOINTS) {
                const landmark = smoothed[idx];
                if (landmark.visibility > VISIBILITY_THRESHOLD) {
                  canvasCtx.beginPath();
                  canvasCtx.arc(landmark.x * width, landmark.y * height, 5, 0, 2 * Math.PI);

                  let color = 'white';
                  if (idx === idxB && jointAngle !== null) {
                    color = isCalibrationRef.current ? '#00bfff' : (jointSafeRef.current ? '#00ff00' : '#ff0000');
                  }

                  canvasCtx.fillStyle = color;
                  canvasCtx.fill();
                  canvasCtx.strokeStyle = 'black';
                  canvasCtx.lineWidth = 1;
                  canvasCtx.stroke();
                }
              }

              if (statusTextRef.current) {
                if (jointAngle === null) {
                  statusTextRef.current.innerText = "Form: Waiting...";
                  statusTextRef.current.style.color = "gray";
                } else if (isCalibrationRef.current) {
                  statusTextRef.current.innerText = "Calibration: Move comfortably (no scoring)";
                  statusTextRef.current.style.color = "blue";
                } else if (jointSafeRef.current) {
                  statusTextRef.current.innerText = "Form: Safe";
                  statusTextRef.current.style.color = "green";
                } else {
                  statusTextRef.current.innerText = "Form: Adjust position";
                  statusTextRef.current.style.color = "red";
                }
              }
            }
          } else {
            smoother2DRef.current.reset();
            smoother3DRef.current.reset();
          }
        } catch (e) {
          console.error('Detection error:', e);
        }
        requestAnimationFrameId = requestAnimationFrame(renderLoop);
      };

      renderLoop();
    };

    initializeCameraAndModel();

    return () => {
      cancelled = true;
      if (requestAnimationFrameId) cancelAnimationFrame(requestAnimationFrameId);
      if (poseLandmarker) poseLandmarker.close();
      poseLandmarkerRef.current = null;
      if (stream) stream.getTracks().forEach(t => t.stop());
      voiceCoachRef.current?.cancel();
    };
  }, [poseModel]);

  const runModelBenchmark = () => {
    const landmarker = poseLandmarkerRef.current;
    const video = videoRef.current;
    if (!landmarker || !video || video.readyState < 2) {
      setBenchmarkResult('Camera/model not ready for benchmark.');
      return;
    }
    const frames = 100;
    const start = performance.now();
    for (let i = 0; i < frames; i++) {
      landmarker.detectForVideo(video, start + i * 16);
    }
    const elapsedMs = performance.now() - start;
    const avgMs = elapsedMs / frames;
    const fps = 1000 / avgMs;
    if (poseModel === 'full' && fps < 20) {
      setBenchmarkResult(
        `Model full: ${avgMs.toFixed(1)} ms/frame (${fps.toFixed(1)} fps < 20) — falling back to lite.`
      );
      setPoseModel('lite');
    } else {
      setBenchmarkResult(`Model ${poseModel}: ${avgMs.toFixed(1)} ms/frame (${fps.toFixed(1)} fps)`);
    }
  };

  const submitCalibration = async (exerciseId, calibrationReps) => {
    setCalibrationStatus('saving');
    try {
      const res = await fetch(`${API_BASE_URL}/api/patient/baselines`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          exercise_id: exerciseId,
          reps: calibrationReps,
          angle_space: angleSpace
        })
      });
      if (!res.ok) throw new Error('Failed to save calibration baseline');
      setCalibrationStatus('saved');
      setBaselineStatusMsg('Calibration saved as pending for doctor review (running in fixed mode).');
      setIsCalibration(false);
    } catch (err) {
      console.error(err);
      setCalibrationStatus('error');
    }
  };

  const handleSubmitSession = async () => {
    if (!selectedExerciseId || !trackerRef.current) return;

    const painValue = parseInt(painRatingRef.current?.value, 10);
    if (isNaN(painValue) || painValue < 0 || painValue > 10) {
      alert("Please enter a valid pain rating (0-10) before submitting.");
      return;
    }

    setSessionStatus('submitting');
    const summary = trackerRef.current.getSummary();

    const payload = {
      plan_id: selfGuidedExercise ? null : (activePlan?._id || null),
      exercise_id: selectedExerciseId,
      self_guided: Boolean(selfGuidedExercise),
      reps_completed: summary.reps,
      form_score: summary.formScore,
      breakdown_score: summary.breakdownScore,
      pain_rating: painValue,
      threshold_mode: selfGuidedExercise ? 'fixed' : summary.assessmentBreakdown.mode_used,
      angle_space: angleSpace,
      injury_profile: selectedExRef.current?.injury_profile || 'none',
      confidence: summary.confidenceMetrics?.confidence ?? null,
      stability: summary.confidenceMetrics?.stability ?? null,
      low_confidence: summary.confidenceMetrics?.low_confidence ?? false,
      time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      assessment_breakdown: summary.assessmentBreakdown,
      landmark_summary: summary.sessionRepSummaries || summary.landmarkSummary
    };

    try {
      const response = await fetch(`${API_BASE_URL}/api/sessions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) throw new Error('Failed to save session');

      setSessionStatus('success');
    } catch (err) {
      console.error(err);
      setSessionStatus('error');
    }
  };

  const handleDownloadMyReport = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/patient/report.pdf`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Failed to download report');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'physiosense-my-report.pdf';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
    }
  };

  if (noPlanMsg) {
    return (
      <div style={{ padding: '20px' }}>
        <h2>Live Pose Detection & Tracking</h2>
        <p style={{ color: '#666', fontSize: '18px' }}>
          No exercise plan assigned yet — check back after your doctor assigns one.
        </p>
      </div>
    );
  }

  return (
    <div>
      <h2>Live Pose Detection & Tracking</h2>

      <div style={{ marginBottom: '20px' }}>
        {selfGuidedExercise ? (
          <strong>Self-Guided Exercise: {selfGuidedExercise.name}</strong>
        ) : (
          <>
            <strong>Select Exercise: </strong>
            <select value={selectedExerciseId} onChange={e => setSelectedExerciseId(e.target.value)}>
              {exercises.map(ex => (
                <option key={ex._id} value={ex._id}>{ex.name}</option>
              ))}
            </select>
            {' '}
            <strong>Threshold Mode: </strong>
            <select value={thresholdMode} onChange={e => setThresholdMode(e.target.value)}>
              <option value="fixed">Fixed (Clinical Envelope)</option>
              <option value="adaptive" disabled={!approvedBaseline}>
                Adaptive {approvedBaseline ? '(Approved Baseline)' : '(Needs Approved Baseline)'}
              </option>
            </select>
            {' '}
            {!isCalibration && selectedExerciseId && (
              <button
                type="button"
                onClick={() => {
                  setIsCalibration(true);
                  setCalibrationStatus('');
                }}
              >
                Recalibrate
              </button>
            )}
          </>
        )}
        {' '}
        <button
          type="button"
          onClick={() => {
            const next = !voiceMuted;
            setVoiceMuted(next);
            voiceCoachRef.current?.setMuted(next);
          }}
        >
          {voiceMuted ? 'Unmute Voice' : 'Mute Voice'}
        </button>
        {' '}
        <strong>Smoothing: </strong>
        <select value={smoothingMode} onChange={e => setSmoothingMode(e.target.value)}>
          <option value="ema">EMA (default)</option>
          <option value="one_euro">One-Euro</option>
        </select>
        {' '}
        <strong>Model: </strong>
        <select value={poseModel} onChange={e => setPoseModel(e.target.value)}>
          <option value="lite">Lite (default)</option>
          <option value="full">Full</option>
        </select>
        {' '}
        <strong>Angle Space: </strong>
        <select value={angleSpace} onChange={e => setAngleSpace(e.target.value)}>
          <option value="2d">2D (default)</option>
          <option value="3d">3D (worldLandmarks)</option>
        </select>
        {' '}
        <button type="button" onClick={runModelBenchmark}>Benchmark (100 frames)</button>
        {' '}
        <button type="button" onClick={handleDownloadMyReport}>Download My Report (PDF)</button>
      </div>

      <p style={{ fontSize: '0.85em', color: '#555' }}>
        FPS: {fpsDisplay} {slowDevice ? '— Slow device' : ''}
        {benchmarkResult ? ` | ${benchmarkResult}` : ''}
      </p>
      {framingWarning && <p style={{ color: 'red', fontWeight: 'bold' }}>{framingWarning}</p>}
      {!isReady && readinessMsg && <p style={{ color: 'orange', fontWeight: 'bold' }}>{readinessMsg}</p>}

      {!voiceAvailable && (
        <p>Voice synthesis unavailable in this browser — showing text cues below.</p>
      )}
      {voiceCueText && !voiceMuted && (
        <p><strong>Coach Cue:</strong> {voiceCueText}</p>
      )}

      {baselineStatusMsg && <p>{baselineStatusMsg}</p>}
      {approvedBaseline && (
        <p>
          Active baseline from {new Date(approvedBaseline.created_at).toLocaleDateString()}
        </p>
      )}
      {calibrationStatus === 'saving' && <p>Saving calibration baseline...</p>}
      {calibrationStatus === 'saved' && <p style={{ color: 'green' }}>Calibration complete! Saved for doctor review.</p>}
      {calibrationStatus === 'error' && <p style={{ color: 'red' }}>Failed to save calibration baseline.</p>}
      {isCalibration && (
        <div style={{ border: '1px solid blue', padding: '10px', marginBottom: '12px' }}>
          <strong>Calibration Mode:</strong> Perform {CALIBRATION_TARGET_REPS} comfortable reps (no scoring).{' '}
          <button type="button" onClick={() => setIsCalibration(false)}>Skip Calibration</button>
        </div>
      )}
      {thresholdMode === 'adaptive' && approvedBaseline && selectedExRef.current?.tracking_config && (
        <p>
          Effective Adaptive Safe Range:{' '}
          {(() => {
            const eff = computeEffectiveSafeRange(selectedExRef.current.tracking_config, approvedBaseline);
            return `${eff.safe_min}° – ${eff.safe_max}°`;
          })()}
        </p>
      )}

      {isLoading && <p>Loading camera and AI model...</p>}
      {errorMsg && <div style={{ color: 'red', border: '1px solid red', padding: '10px' }}><strong>Error:</strong> {errorMsg}</div>}

      <div style={{ display: 'flex', gap: '20px', alignItems: 'flex-start' }}>
        <div style={{ position: 'relative', width: '640px', height: '480px', transform: 'scaleX(-1)' }}>
          <video ref={videoRef} style={{ position: 'absolute', width: '100%', height: '100%', objectFit: 'cover' }} autoPlay playsInline />
          <canvas ref={canvasRef} style={{ position: 'absolute', width: '100%', height: '100%', zIndex: 10 }} />
        </div>

        <div style={{ padding: '20px', border: '2px solid #ccc', minWidth: '250px' }}>
          <h3>{isCalibration ? 'Calibration Reps' : 'Rep Counter'}</h3>
          <h1 style={{ fontSize: '48px', margin: '10px 0' }}>
            {reps} / {isCalibration ? CALIBRATION_TARGET_REPS : TARGET_REPS}
          </h1>
          <div style={{ fontSize: '18px', fontWeight: 'bold' }} ref={statusTextRef}>Form: Waiting...</div>
          <div style={{ fontSize: '14px', marginTop: '6px' }} ref={confidenceTextRef}>Tracking: Waiting...</div>

          {setComplete && (
            <div style={{ marginTop: '20px' }}>
              <div style={{ color: 'green', fontWeight: 'bold', fontSize: '20px', marginBottom: '15px' }}>
                SET COMPLETE! 🎉
              </div>

              {sessionBreakdown && (() => {
                const failedLines = getFailedCriterionMessages(sessionBreakdown);
                return failedLines.length > 0 ? (
                  <div style={{ marginBottom: '12px' }}>
                    <strong>Tips to improve:</strong>
                    <ul>
                      {failedLines.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  </div>
                ) : null;
              })()}

              {sessionStatus !== 'success' && (
                <div style={{ padding: '15px', background: '#f5f5f5', border: '1px solid #ddd' }}>
                  <label style={{ display: 'block', marginBottom: '10px' }}>
                    <strong>Pain Rating (0-10):</strong><br />
                    <input type="number" min="0" max="10" ref={painRatingRef} style={{ marginTop: '5px' }} />
                  </label>
                  <button onClick={handleSubmitSession} disabled={sessionStatus === 'submitting'}>
                    {sessionStatus === 'submitting' ? 'Submitting...' : 'Submit Session'}
                  </button>
                  {sessionStatus === 'error' && (
                    <div style={{ color: 'red', marginTop: '10px' }}>Failed to submit session to backend.</div>
                  )}
                </div>
              )}

              {sessionStatus === 'success' && (
                <div style={{ color: 'green', padding: '10px', border: '1px solid green', background: '#e8f5e9' }}>
                  Session successfully logged!
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
