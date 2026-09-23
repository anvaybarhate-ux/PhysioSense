import CameraView from './portals/patient/CameraView.jsx';
import AuthPortal from './portals/AuthPortal.jsx';
import DoctorDashboard from './portals/doctor/DoctorDashboard.jsx';
import AdminDashboard from './portals/admin/AdminDashboard.jsx';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';

function AppContent() {
  const { user, logout } = useAuth();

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
        <CameraView />
      ) : user.role === 'doctor' ? (
        <DoctorDashboard />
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
