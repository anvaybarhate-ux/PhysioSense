import React, { useEffect, useRef, useState } from 'react';
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import { useAuth } from '../../context/AuthContext';
import { API_BASE_URL } from '../../config/api';

const BODY_JOINTS = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
const VISIBILITY_THRESHOLD = 0.6;
const EMA_ALPHA = 0.4;
const HYS_BUFFER = 5;
const TARGET_REPS = 10;
const MIN_REP_DURATION_MS = 350;

const CONNECTIONS = [
  [11, 12], [23, 24], [11, 23], [12, 24],
  [11, 13], [13, 15], [12, 14], [14, 16],
  [23, 25], [25, 27], [24, 26], [26, 28],
  [0, 11], [0, 12]
];

function calculateAngle(a, b, c) {
  const radians = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x);
  let angle = Math.abs(radians * 180.0 / Math.PI);
  if (angle > 180.0) angle = 360.0 - angle;
  return angle;
}

function getSafeState(angle, currentState, minIn, maxIn, minOut, maxOut) {
  if (currentState) {
    if (angle < minOut || angle > maxOut) return false;
    return true;
  } else {
    if (angle >= minIn && angle <= maxIn) return true;
    return false;
  }
}

export default function CameraView() {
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

  const painRatingRef = useRef(null);
  const prevLandmarksRef = useRef([]);
  
  // Tracking refs
  const jointSafeRef = useRef(true);
  const repStateRef = useRef('START');
  const repsRef = useRef(0);
  const repStartTimeRef = useRef(0);
  const safeRepsCountRef = useRef(0);
  const currentRepSafeRef = useRef(true);
  const currentRepAnglesRef = useRef({ min: 180, max: 0 });
  const landmarkSummaryRef = useRef([]);
  const statusTextRef = useRef(null);

  // Store selected exercise ref to access inside requestAnimationFrame closure
  const selectedExRef = useRef(null);
  useEffect(() => {
    selectedExRef.current = exercises.find(e => e._id === selectedExerciseId);
    
    // Reset state when exercise changes
    repsRef.current = 0;
    setReps(0);
    setSetComplete(false);
    setSessionStatus(null);
    repStateRef.current = 'START';
    jointSafeRef.current = true;
    currentRepSafeRef.current = true;
    landmarkSummaryRef.current = [];
    safeRepsCountRef.current = 0;
    currentRepAnglesRef.current = { min: 180, max: 0 };
  }, [selectedExerciseId, exercises]);

  const [activePlan, setActivePlan] = useState(null);
  const [noPlanMsg, setNoPlanMsg] = useState(false);

  // Load active plan on mount
  useEffect(() => {
    const loadPlan = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/patient/plan`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) {
          const plan = await res.json();
          setActivePlan(plan);
          // plan.items contains { exercise_id: { _id, name, tracking_config }, sets, reps, frequency }
          const planExercises = plan.items.map(item => item.exercise_id);
          setExercises(planExercises);
          if (planExercises.length > 0) setSelectedExerciseId(planExercises[0]._id);
        } else if (res.status === 404) {
          setNoPlanMsg(true);
        }
      } catch (e) {
        console.error("Failed to fetch plan", e);
      }
    };
    if (token) loadPlan();
  }, [token]);

  useEffect(() => {
    let poseLandmarker;
    let requestAnimationFrameId;
    let stream;

    const initializeCameraAndModel = async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.12/wasm'
        );
        const modelAssetPath = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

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

        stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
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
      
      const renderLoop = () => {
        if (!video || video.currentTime === lastVideoTime) {
          requestAnimationFrameId = requestAnimationFrame(renderLoop);
          return;
        }
        lastVideoTime = video.currentTime;
        
        try {
          const results = poseLandmarker.detectForVideo(video, performance.now());
          canvasCtx.clearRect(0, 0, width, height);
          
          if (results.landmarks && results.landmarks.length > 0) {
            const rawLandmarks = results.landmarks[0];
            const smoothed = [];
            const prev = prevLandmarksRef.current;

            for (let i = 0; i < rawLandmarks.length; i++) {
              const current = rawLandmarks[i];
              if (prev[i]) {
                smoothed[i] = {
                  x: prev[i].x + EMA_ALPHA * (current.x - prev[i].x),
                  y: prev[i].y + EMA_ALPHA * (current.y - prev[i].y),
                  z: prev[i].z + EMA_ALPHA * (current.z - prev[i].z),
                  visibility: current.visibility
                };
              } else {
                smoothed[i] = { ...current };
              }
            }
            prevLandmarksRef.current = smoothed;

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
            if (ex && ex.tracking_config) {
              const cfg = ex.tracking_config;
              const minInner = cfg.safe_min + HYS_BUFFER;
              const maxInner = cfg.safe_max - HYS_BUFFER;
              const minOuter = cfg.safe_min - HYS_BUFFER;
              const maxOuter = cfg.safe_max + HYS_BUFFER;

              // Note: For now we only track ONE joint per exercise (the triplet in config)
              const [idxA, idxB, idxC] = cfg.landmark_triplet.map(Number);
              let jointAngle = null;

              if (smoothed[idxA]?.visibility > VISIBILITY_THRESHOLD && 
                  smoothed[idxB]?.visibility > VISIBILITY_THRESHOLD && 
                  smoothed[idxC]?.visibility > VISIBILITY_THRESHOLD) {
                jointAngle = calculateAngle(smoothed[idxA], smoothed[idxB], smoothed[idxC]);
                jointSafeRef.current = getSafeState(jointAngle, jointSafeRef.current, minInner, maxInner, minOuter, maxOuter);
              }

              const now = performance.now();
              if (repsRef.current < TARGET_REPS && jointAngle !== null) {
                if (!jointSafeRef.current) {
                  currentRepSafeRef.current = false;
                }
                
                if (jointAngle > currentRepAnglesRef.current.max) currentRepAnglesRef.current.max = jointAngle;
                if (jointAngle < currentRepAnglesRef.current.min) currentRepAnglesRef.current.min = jointAngle;

                const currentState = repStateRef.current;
                
                if (currentState === 'START') {
                  if (jointAngle > cfg.phase_high_threshold) {
                    repStateRef.current = 'EXTENDED';
                    currentRepSafeRef.current = true;
                    currentRepAnglesRef.current = { min: jointAngle, max: jointAngle };
                  }
                } else if (currentState === 'EXTENDED') {
                  if (jointAngle < cfg.phase_low_threshold) {
                    repStateRef.current = 'FLEXED';
                    repStartTimeRef.current = now;
                  }
                } else if (currentState === 'FLEXED') {
                  if (jointAngle > cfg.phase_high_threshold) {
                    if (now - repStartTimeRef.current >= MIN_REP_DURATION_MS) {
                      repStateRef.current = 'EXTENDED';
                      repsRef.current += 1;
                      
                      if (currentRepSafeRef.current) {
                        safeRepsCountRef.current += 1;
                      }

                      landmarkSummaryRef.current.push({
                        rep_number: repsRef.current,
                        peak_flex_angle: Math.round(currentRepAnglesRef.current.min),
                        peak_extend_angle: Math.round(currentRepAnglesRef.current.max),
                        was_safe: currentRepSafeRef.current
                      });

                      setReps(repsRef.current);
                      if (repsRef.current >= TARGET_REPS) {
                        setSetComplete(true);
                      }

                      currentRepSafeRef.current = true;
                      currentRepAnglesRef.current = { min: jointAngle, max: jointAngle };
                    }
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
                    color = jointSafeRef.current ? '#00ff00' : '#ff0000';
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
             prevLandmarksRef.current = [];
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
      if (requestAnimationFrameId) cancelAnimationFrame(requestAnimationFrameId);
      if (poseLandmarker) poseLandmarker.close();
      if (stream) stream.getTracks().forEach(t => t.stop());
    };
  }, []);

  const handleSubmitSession = async () => {
    if (!selectedExerciseId) return;

    const painValue = parseInt(painRatingRef.current?.value, 10);
    if (isNaN(painValue) || painValue < 0 || painValue > 10) {
      alert("Please enter a valid pain rating (0-10) before submitting.");
      return;
    }

    setSessionStatus('submitting');
    const formScore = Math.round((safeRepsCountRef.current / repsRef.current) * 100) || 0;

    const payload = {
      plan_id: activePlan?._id || null,
      exercise_id: selectedExerciseId,
      reps_completed: repsRef.current,
      form_score: formScore,
      pain_rating: painValue,
      landmark_summary: landmarkSummaryRef.current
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
        <strong>Select Exercise: </strong>
        <select value={selectedExerciseId} onChange={e => setSelectedExerciseId(e.target.value)}>
          {exercises.map(ex => (
            <option key={ex._id} value={ex._id}>{ex.name}</option>
          ))}
        </select>
      </div>
      
      {isLoading && <p>Loading camera and AI model...</p>}
      {errorMsg && <div style={{ color: 'red', border: '1px solid red', padding: '10px' }}><strong>Error:</strong> {errorMsg}</div>}

      <div style={{ display: 'flex', gap: '20px', alignItems: 'flex-start' }}>
        <div style={{ position: 'relative', width: '640px', height: '480px', transform: 'scaleX(-1)' }}>
          <video ref={videoRef} style={{ position: 'absolute', width: '100%', height: '100%', objectFit: 'cover' }} autoPlay playsInline />
          <canvas ref={canvasRef} style={{ position: 'absolute', width: '100%', height: '100%', zIndex: 10 }} />
        </div>

        <div style={{ padding: '20px', border: '2px solid #ccc', minWidth: '250px' }}>
          <h3>Rep Counter</h3>
          <h1 style={{ fontSize: '48px', margin: '10px 0' }}>{reps} / {TARGET_REPS}</h1>
          <div style={{ fontSize: '18px', fontWeight: 'bold' }} ref={statusTextRef}>Form: Waiting...</div>
          
          {setComplete && (
            <div style={{ marginTop: '20px' }}>
              <div style={{ color: 'green', fontWeight: 'bold', fontSize: '20px', marginBottom: '15px' }}>
                SET COMPLETE! 🎉
              </div>
              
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
