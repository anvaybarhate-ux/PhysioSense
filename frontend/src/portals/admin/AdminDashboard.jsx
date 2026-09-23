import React, { useState } from 'react';
import PendingDoctors from './PendingDoctors';
import PendingExercises from './PendingExercises';
import PlatformStats from './PlatformStats';
import AuditLogs from './AuditLogs';

export default function AdminDashboard() {
  const [activeTab, setActiveTab] = useState('stats'); // 'stats', 'doctors', 'exercises', 'audit'

  return (
    <div style={{ padding: '20px' }}>
      <h2>Admin Dashboard</h2>
      
      <div style={{ display: 'flex', gap: '10px', marginBottom: '20px' }}>
        <button 
          onClick={() => setActiveTab('stats')}
          style={{ fontWeight: activeTab === 'stats' ? 'bold' : 'normal' }}
        >
          Platform Stats
        </button>
        <button 
          onClick={() => setActiveTab('doctors')}
          style={{ fontWeight: activeTab === 'doctors' ? 'bold' : 'normal' }}
        >
          Pending Doctors
        </button>
        <button 
          onClick={() => setActiveTab('exercises')}
          style={{ fontWeight: activeTab === 'exercises' ? 'bold' : 'normal' }}
        >
          Pending Library Exercises
        </button>
        <button 
          onClick={() => setActiveTab('audit')}
          style={{ fontWeight: activeTab === 'audit' ? 'bold' : 'normal' }}
        >
          Audit Logs
        </button>
      </div>

      <div style={{ border: '1px solid #ccc', padding: '20px' }}>
        {activeTab === 'stats' && <PlatformStats />}
        {activeTab === 'doctors' && <PendingDoctors />}
        {activeTab === 'exercises' && <PendingExercises />}
        {activeTab === 'audit' && <AuditLogs />}
      </div>
    </div>
  );
}
