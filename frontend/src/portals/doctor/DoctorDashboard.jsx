import React, { useState } from 'react';
import PatientList from './PatientList';
import PatientTrends from './PatientTrends';
import PlanAssignmentForm from './PlanAssignmentForm';
import PendingPersonalExercises from './PendingPersonalExercises';

export default function DoctorDashboard() {
  const [activeTab, setActiveTab] = useState('patients'); // 'patients', 'trends', 'assign', 'pending_exercises'
  const [selectedPatientId, setSelectedPatientId] = useState(null);

  const handleSelectPatientForTrends = (patientId) => {
    setSelectedPatientId(patientId);
    setActiveTab('trends');
  };

  return (
    <div style={{ padding: '20px' }}>
      <h2>Doctor Dashboard</h2>
      <div style={{ display: 'flex', gap: '10px', marginBottom: '20px' }}>
        <button 
          onClick={() => setActiveTab('patients')}
          style={{ fontWeight: activeTab === 'patients' ? 'bold' : 'normal' }}
        >
          My Patients
        </button>
        <button 
          onClick={() => setActiveTab('assign')}
          style={{ fontWeight: activeTab === 'assign' ? 'bold' : 'normal' }}
        >
          Assign New Plan
        </button>
        <button 
          onClick={() => setActiveTab('pending_exercises')}
          style={{ fontWeight: activeTab === 'pending_exercises' ? 'bold' : 'normal' }}
        >
          Pending Personal Exercises
        </button>
        {selectedPatientId && (
          <button 
            onClick={() => setActiveTab('trends')}
            style={{ fontWeight: activeTab === 'trends' ? 'bold' : 'normal' }}
          >
            Patient Trends
          </button>
        )}
      </div>

      <div style={{ border: '1px solid #ccc', padding: '20px' }}>
        {activeTab === 'patients' && (
          <PatientList onSelectPatient={handleSelectPatientForTrends} />
        )}
        {activeTab === 'assign' && (
          <PlanAssignmentForm onSuccess={() => setActiveTab('patients')} />
        )}
        {activeTab === 'pending_exercises' && (
          <PendingPersonalExercises />
        )}
        {activeTab === 'trends' && selectedPatientId && (
          <PatientTrends patientId={selectedPatientId} />
        )}
      </div>
    </div>
  );
}
