import { useState } from 'react';
import CameraView from './portals/patient/CameraView.jsx';
import SubmitPersonalExercise from './portals/patient/SubmitPersonalExercise.jsx';
import AuthPortal from './portals/AuthPortal.jsx';
import DoctorDashboard from './portals/doctor/DoctorDashboard.jsx';
import AdminDashboard from './portals/admin/AdminDashboard.jsx';
import ResearchRecording from './portals/research/ResearchRecording.jsx';
import VideoEvalMode from './portals/research/VideoEvalMode.jsx';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';

function AppContent() {
  const { user, logout } = useAuth();
  const [patientTab, setPatientTab] = useState('camera');
  const [researchMode, setResearchMode] = useState(false);
  const [researchTab, setResearchTab] = useState('recording');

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
        <div>
          <div style={{ padding: '10px' }}>
            <button onClick={() => setPatientTab('camera')}>Workout Camera</button>{' '}
            <button onClick={() => setPatientTab('personal')}>Submit Personal Exercise</button>
          </div>
          {patientTab === 'camera' ? <CameraView /> : <SubmitPersonalExercise />}
        </div>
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
