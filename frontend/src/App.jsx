import { useEffect, useState } from 'react';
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
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { API_BASE_URL } from './config/api.js';

function AppContent() {
  const { user, token, logout } = useAuth();
  const [patientTab, setPatientTab] = useState('camera');
  const [activeCallRoom, setActiveCallRoom] = useState(null);
  const [joinedCallRoom, setJoinedCallRoom] = useState(null);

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
    return (
      <div>
        <h1>PhysioSense</h1>
        <AuthPortal />
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px', background: '#eee' }}>
        <h1>PhysioSense Portal ({user.role})</h1>
        <div>
          <NotificationBell />
          <span style={{ marginRight: '15px' }}>Logged in as: {user.name}</span>
          <button onClick={logout}>Log Out</button>
        </div>
      </div>
      
      {/* 
        Temporary routing logic until full react-router integration in later phases.
        For Workstream B, if it's a patient we show CameraView.
        Doctor/Admin views aren't built yet, so just show a placeholder.
      */}
      {user.role === 'patient' ? (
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
