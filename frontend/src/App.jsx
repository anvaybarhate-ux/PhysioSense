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
import physioLogo from './assets/physiosense-logo.svg';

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
      <AuthPortal
        initialMode={authView?.mode || 'login'}
        initialRole={authView?.role || 'patient'}
        onBackToHome={() => setAuthView(null)}
      />
    );
  }

  return (
    <div>
      <header className="phy-portal-header">
        <div className="phy-portal-brand">
          <span className="phy-portal-brand-tile" aria-hidden="true">
            <img src={physioLogo} alt="" />
          </span>
          <h1 style={{ margin: 0, fontSize: '20px' }}>PhysioSense ({user.role})</h1>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <NotificationBell />
          {(user.researcher || user.role === 'admin') && (
            <button
              type="button"
              className={researchMode ? 'phy-tab-btn-active' : ''}
              onClick={() => setResearchMode(!researchMode)}
            >
              {researchMode ? 'Exit Research Mode' : 'Research Recording'}
            </button>
          )}
          <span style={{ color: 'var(--phy-muted)', fontSize: '14px' }}>Logged in as: {user.name}</span>
          <button type="button" onClick={logout}>Log Out</button>
        </div>
      </header>
      <main className="phy-portal-shell">
      {researchMode && (user.researcher || user.role === 'admin') ? (
        <div>
          <div className="phy-tab-bar" style={{ marginBottom: '16px', borderRadius: '12px' }}>
            <button
              type="button"
              className={researchTab === 'recording' ? 'phy-tab-btn-active' : ''}
              onClick={() => setResearchTab('recording')}
            >
              Research Recording Mode
            </button>
            <button
              type="button"
              className={researchTab === 'video_eval' ? 'phy-tab-btn-active' : ''}
              onClick={() => setResearchTab('video_eval')}
            >
              Video File Evaluation Mode
            </button>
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
              <div style={{ padding: '12px 16px', background: 'var(--phy-tint)', border: '1px solid rgba(46,125,91,0.3)', borderRadius: '12px', marginBottom: '12px' }}>
                <strong>Incoming video call from Dr. {activeCallRoom.doctor_id?.name || 'Doctor'}</strong>{' '}
                <button type="button" className="phy-tab-btn-active" onClick={() => setJoinedCallRoom(activeCallRoom)}>
                  Join Video Call
                </button>
              </div>
            )}
            <div className="phy-tab-bar" style={{ marginBottom: '16px', borderRadius: '12px' }}>
              <button type="button" className={patientTab === 'camera' ? 'phy-tab-btn-active' : ''} onClick={() => setPatientTab('camera')}>Workout Camera</button>
              <button type="button" className={patientTab === 'progress' ? 'phy-tab-btn-active' : ''} onClick={() => setPatientTab('progress')}>My Progress</button>
              <button type="button" className={patientTab === 'self_guided' ? 'phy-tab-btn-active' : ''} onClick={() => setPatientTab('self_guided')}>Self-Guided</button>
              <button type="button" className={patientTab === 'personal' ? 'phy-tab-btn-active' : ''} onClick={() => setPatientTab('personal')}>Submit Personal Exercise</button>
              <button type="button" className={patientTab === 'caregivers' ? 'phy-tab-btn-active' : ''} onClick={() => setPatientTab('caregivers')}>Caregivers</button>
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
      </main>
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
