import { Suspense, lazy, useEffect, useState } from 'react';
import CameraView from './portals/patient/CameraView.jsx';
import SubmitPersonalExercise from './portals/patient/SubmitPersonalExercise.jsx';
import PatientProgress from './portals/patient/PatientProgress.jsx';
import CaregiverInvite from './portals/patient/CaregiverInvite.jsx';
import SelfGuidedPractice from './portals/patient/self-guided-practice/SelfGuidedPractice.jsx';
import AuthPortal from './portals/AuthPortal.jsx';
import DoctorDashboard from './portals/doctor/DoctorDashboard.jsx';
import AdminDashboard from './portals/admin/AdminDashboard.jsx';
import CaregiverDashboard from './portals/caregiver/CaregiverDashboard.jsx';
import NotificationBell from './components/NotificationBell.jsx';
import VideoCallRoom from './portals/shared/VideoCallRoom.jsx';
import ResearchRecording from './portals/research/ResearchRecording.jsx';
import VideoEvalMode from './portals/research/VideoEvalMode.jsx';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { API_BASE_URL } from './config/api.js';

const LandingHero = lazy(() => import('./portals/landing/LandingHero.jsx'));

function AppContent() {
  const { user, token, logout } = useAuth();
  const [patientTab, setPatientTab] = useState('camera');
  const [authView, setAuthView] = useState(null); // null | { mode, role }
  const [activeCallRoom, setActiveCallRoom] = useState(null);
  const [joinedCallRoom, setJoinedCallRoom] = useState(null);
  const [researchMode, setResearchMode] = useState(false);
  const [researchTab, setResearchTab] = useState('recording');

  useEffect(() => {
    if (!token || user?.role !== 'patient' || joinedCallRoom) return;
    let active = true;
    const poll = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/calls/active`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const data = await res.json();
        if (active && res.ok) {
          setActiveCallRoom(data.room || null);
        }
      } catch {
        // ignore polling errors
      }
    };
    poll();
    const id = setInterval(poll, 5000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [token, user?.role, joinedCallRoom]);

  if (!user) {
    if (!authView && (typeof window === 'undefined' || window.location.pathname === '/')) {
      return (
        <Suspense fallback={<div style={{ padding: '24px' }}>Loading PhysioSense...</div>}>
          <LandingHero
            onLogin={() => setAuthView({ mode: 'login', role: 'patient' })}
            onStartSession={() => setAuthView({ mode: 'register', role: 'patient' })}
            onForClinicians={() => setAuthView({ mode: 'register', role: 'doctor' })}
          />
        </Suspense>
      );
    }
    return (
      <div>
        <h1>PhysioSense</h1>
        <AuthPortal
          initialMode={authView?.mode || 'login'}
          initialRole={authView?.role || 'patient'}
          onBackToHome={() => setAuthView(null)}
        />
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px', background: '#eee' }}>
        <h1>PhysioSense Portal ({user.role})</h1>
        <div>
          <NotificationBell />
          {(user.researcher || user.role === 'admin') && (
            <button type="button" onClick={() => setResearchMode(!researchMode)} style={{ marginRight: '15px' }}>
              {researchMode ? 'Exit Research Mode' : 'Research Recording'}
            </button>
          )}
          <span style={{ marginRight: '15px' }}>Logged in as: {user.name}</span>
          <button onClick={logout}>Log Out</button>
        </div>
      </div>
      {researchMode && (user.researcher || user.role === 'admin') ? (
        <div>
          <div style={{ padding: '10px', borderBottom: '1px solid #ddd' }}>
            <button type="button" onClick={() => setResearchTab('recording')}>Research Recording Mode</button>{' '}
            <button type="button" onClick={() => setResearchTab('video_eval')}>Video File Evaluation Mode</button>
          </div>
          {researchTab === 'recording' ? <ResearchRecording /> : <VideoEvalMode />}
        </div>
      ) : user.role === 'patient' ? (
        joinedCallRoom ? (
          <VideoCallRoom
            room={joinedCallRoom}
            onLeave={() => {
              setJoinedCallRoom(null);
              setActiveCallRoom(null);
            }}
          />
        ) : (
          <div>
            {activeCallRoom && (
              <div style={{ padding: '10px', background: '#e0f2fe', borderBottom: '1px solid #93c5fd' }}>
                <strong>Incoming video call from Dr. {activeCallRoom.doctor_id?.name || 'Doctor'}</strong>{' '}
                <button type="button" onClick={() => setJoinedCallRoom(activeCallRoom)}>
                  Join Video Call
                </button>
              </div>
            )}
            <div style={{ padding: '10px' }}>
              <button onClick={() => setPatientTab('camera')}>Workout Camera</button>{' '}
              <button onClick={() => setPatientTab('progress')}>My Progress</button>{' '}
              <button onClick={() => setPatientTab('self_guided')}>Self-Guided</button>{' '}
              <button onClick={() => setPatientTab('personal')}>Submit Personal Exercise</button>{' '}
              <button onClick={() => setPatientTab('caregivers')}>Caregivers</button>
            </div>
            {patientTab === 'camera' ? (
              <CameraView />
            ) : patientTab === 'progress' ? (
              <PatientProgress />
            ) : patientTab === 'self_guided' ? (
              <SelfGuidedPractice />
            ) : patientTab === 'personal' ? (
              <SubmitPersonalExercise />
            ) : (
              <CaregiverInvite />
            )}
          </div>
        )
      ) : user.role === 'doctor' ? (
        user.is_verified ? <DoctorDashboard /> : (
          <div style={{ padding: '20px' }}>
            <h2>Doctor Dashboard</h2>
            <p style={{ color: 'orange', fontWeight: 'bold' }}>
              Your account is currently pending verification by an administrator. You will gain access to patients once verified.
            </p>
          </div>
        )
      ) : user.role === 'admin' ? (
        <AdminDashboard />
      ) : user.role === 'caregiver' ? (
        <CaregiverDashboard />
      ) : user.role === 'public' ? (
        <SelfGuidedPractice />
      ) : (
        <div style={{ padding: '20px' }}>
          <h2>{user.role} Dashboard</h2>
          <p>Dashboard UI not built yet.</p>
        </div>
      )}
    </div>
  );
}

function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}

export default App;
