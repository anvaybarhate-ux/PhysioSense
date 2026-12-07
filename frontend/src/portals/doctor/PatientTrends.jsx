import React, { useEffect, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { useAuth } from '../../context/AuthContext';
import { API_BASE_URL } from '../../config/api';

export default function PatientTrends({ patientId }) {
  const { token } = useAuth();
  
  const [activePlan, setActivePlan] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [selfGuidedSessions, setSelfGuidedSessions] = useState([]);
  const [approvedBaselines, setApprovedBaselines] = useState([]);
  const [includeLowConfidence, setIncludeLowConfidence] = useState(false);
  const [longitudinal, setLongitudinal] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchTrends = async () => {
      try {
        const [res, longRes] = await Promise.all([
          fetch(`${API_BASE_URL}/api/doctor/patients/${patientId}/trends`, {
            headers: { 'Authorization': `Bearer ${token}` }
          }),
          fetch(`${API_BASE_URL}/api/doctor/patients/${patientId}/longitudinal`, {
            headers: { 'Authorization': `Bearer ${token}` }
          })
        ]);
        const data = await res.json();
        
        if (!res.ok) throw new Error(data.error?.message || 'Failed to fetch trends');
        
        setActivePlan(data.activePlan);
        setSessions(data.sessions);
        setSelfGuidedSessions(data.selfGuidedSessions || []);
        setApprovedBaselines(data.approvedBaselines || []);
        if (longRes.ok) {
          setLongitudinal(await longRes.json());
        }
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };
    
    if (token && patientId) fetchTrends();
  }, [token, patientId]);

  if (loading) return <div>Loading patient trends...</div>;
  if (error) return <div style={{ color: 'red' }}>Error: {error}</div>;

  const isLowConfidenceSession = (s) =>
    Boolean(
      s.low_confidence ||
        (s.confidence != null && s.confidence < 0.6) ||
        (Array.isArray(s.landmark_summary) && s.landmark_summary.some(r => r && r.low_confidence))
    );

  const filteredSessions = includeLowConfidence
    ? sessions
    : sessions.filter(s => !isLowConfidenceSession(s));
  const lowConfidenceCount = sessions.filter(isLowConfidenceSession).length;

  // Very basic adherence calculation: Sessions in last 7 days vs Expected Weekly Frequency
  const oneWeekAgo = new Date();
  oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);
  
  const sessionsThisWeek = filteredSessions.filter(s => new Date(s.createdAt) > oneWeekAgo);
  const avgFormScore =
    filteredSessions.length > 0
      ? Math.round(filteredSessions.reduce((acc, s) => acc + (s.form_score || 0), 0) / filteredSessions.length)
      : null;
  
  // Map exact dropdown values to expected weekly sessions
  const freqMap = {
    'daily': 7,
    '6x/week': 6,
    '5x/week': 5,
    '4x/week': 4,
    '3x/week': 3,
    '2x/week': 2,
    '1x/week': 1
  };

  let expectedWeeklySessions = 0;
  if (activePlan && activePlan.items) {
    activePlan.items.forEach(item => {
      expectedWeeklySessions += (freqMap[item.frequency] || 0);
    });
  }

  let adherencePercent = 0;
  if (expectedWeeklySessions > 0) {
    adherencePercent = Math.min(100, Math.round((sessionsThisWeek.length / expectedWeeklySessions) * 100));
  }

  const latestSession = sessions[0] || null;
  const latestBreakdown = latestSession?.assessment_breakdown || null;

  const angleSpacesUsed = new Set([
    ...sessions.map(s => s.angle_space || '2d'),
    ...approvedBaselines.map(b => b.angle_space || '2d')
  ]);
  const hasMixedAngleSpaces = angleSpacesUsed.size > 1;

  const handleDownloadReport = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/doctor/patients/${patientId}/report.pdf`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Failed to download report');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `physiosense-report-${patientId}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div>
      <h3>Patient Trends</h3>
      <button type="button" onClick={handleDownloadReport} style={{ marginBottom: '12px' }}>
        Download PDF Report
      </button>

      {hasMixedAngleSpaces && (
        <div style={{ color: 'orange', border: '1px solid orange', padding: '10px', marginBottom: '12px' }}>
          Warning: Patient&apos;s baseline and sessions mix 2D and 3D angle spaces — thresholds may not be directly comparable.
        </div>
      )}
      
      <div style={{ padding: '15px', background: '#eef', border: '1px solid #ccd', marginBottom: '20px' }}>
        <h4 style={{ margin: '0 0 10px 0' }}>Adherence Overview (Past 7 Days)</h4>
        <p><strong>Sessions Completed:</strong> {sessionsThisWeek.length}</p>
        <p><strong>Expected Sessions:</strong> {expectedWeeklySessions || 'Unknown (cannot parse frequency)'}</p>
        <p>
          <strong>Adherence:</strong> 
          <span style={{ 
            color: adherencePercent >= 80 ? 'green' : adherencePercent >= 50 ? 'orange' : 'red',
            marginLeft: '10px',
            fontWeight: 'bold',
            fontSize: '1.2em'
          }}>
            {adherencePercent}%
          </span>
        </p>
        {avgFormScore !== null && (
          <p><strong>Average Form Score:</strong> {avgFormScore}%</p>
        )}
        <label>
          <input
            type="checkbox"
            checked={includeLowConfidence}
            onChange={e => setIncludeLowConfidence(e.target.checked)}
          />{' '}
          Include low-confidence sessions ({lowConfidenceCount} flagged)
        </label>
      </div>

      {latestSession && latestBreakdown && (
        <div style={{ border: '1px solid #ccc', padding: '12px', marginBottom: '20px' }}>
          <h4>Latest Session Breakdown ({latestSession.exercise_id?.name || 'Exercise'})</h4>
          <p>
            <strong>Form Score {latestSession.form_score}%</strong>
            {latestSession.breakdown_score != null || latestBreakdown.breakdown_score != null
              ? ` | Breakdown Score ${latestSession.breakdown_score ?? latestBreakdown.breakdown_score}%`
              : ''}{' '}
            ({latestBreakdown.mode_used || latestSession.threshold_mode || 'fixed'}):{' '}
            ROM {latestBreakdown.criteria?.rom?.status},{' '}
            Speed {latestBreakdown.criteria?.speed?.status},{' '}
            Alignment {latestBreakdown.criteria?.alignment?.status},{' '}
            Consistency {latestBreakdown.criteria?.consistency?.status}
          </p>
          <ul>
            <li>
              ROM: {latestBreakdown.criteria?.rom?.status} — measured{' '}
              {latestBreakdown.criteria?.rom?.measured
                ? `${latestBreakdown.criteria.rom.measured.min}°–${latestBreakdown.criteria.rom.measured.max}°`
                : 'n/a'}{' '}
              (target {latestBreakdown.criteria?.rom?.target?.min}°–{latestBreakdown.criteria?.rom?.target?.max}°)
            </li>
            <li>
              Speed: {latestBreakdown.criteria?.speed?.status} — measured{' '}
              {latestBreakdown.criteria?.speed?.measured != null ? `${latestBreakdown.criteria.speed.measured}s` : 'n/a'}{' '}
              (target {latestBreakdown.criteria?.speed?.target?.min}s–{latestBreakdown.criteria?.speed?.target?.max}s)
            </li>
            <li>
              Alignment{latestBreakdown.criteria?.alignment?.label ? ` (${latestBreakdown.criteria.alignment.label})` : ''}:{' '}
              {latestBreakdown.criteria?.alignment?.status}
              {latestBreakdown.criteria?.alignment?.measured != null
                ? (() => {
                    const m = latestBreakdown.criteria.alignment.measured;
                    const t = latestBreakdown.criteria.alignment.target;
                    const mStr = typeof m === 'object' ? `${m.min}°–${m.max}°` : `${m}°`;
                    const tStr = t?.min != null && t?.max != null
                      ? `${t.min}°–${t.max}°`
                      : t?.min != null
                        ? `≥ ${t.min}°`
                        : t?.max != null
                          ? `≤ ${t.max}°`
                          : 'n/a';
                    return ` — measured ${mStr} (target ${tStr})`;
                  })()
                : ''}
            </li>
            <li>
              Consistency: {latestBreakdown.criteria?.consistency?.status} — SD{' '}
              {latestBreakdown.criteria?.consistency?.measured != null ? `${latestBreakdown.criteria.consistency.measured}°` : 'n/a'}{' '}
              (target ≤ {latestBreakdown.criteria?.consistency?.target?.max}°)
            </li>
          </ul>
          {Array.isArray(latestBreakdown.per_rep) && latestBreakdown.per_rep.length > 0 && (
            <details>
              <summary>Per-rep breakdown ({latestBreakdown.per_rep.length} reps)</summary>
              <table>
                <thead>
                  <tr>
                    <th>Rep</th>
                    <th>ROM</th>
                    <th>Speed</th>
                    <th>Alignment</th>
                  </tr>
                </thead>
                <tbody>
                  {latestBreakdown.per_rep.map(rep => (
                    <tr key={rep.rep_number}>
                      <td>#{rep.rep_number}</td>
                      <td>{rep.rom?.status} ({rep.rom?.measured?.min}°–{rep.rom?.measured?.max}°)</td>
                      <td>{rep.speed?.status} ({rep.speed?.measured}s)</td>
                      <td>
                        {rep.alignment?.status}
                        {rep.alignment?.measured != null
                          ? ` (${typeof rep.alignment.measured === 'object' ? `${rep.alignment.measured.min}°–${rep.alignment.measured.max}°` : `${rep.alignment.measured}°`})`
                          : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          )}
        </div>
      )}

      {longitudinal && longitudinal.exercises?.length > 0 && (
        <div style={{ marginBottom: '20px' }}>
          <h4>Longitudinal Trends &amp; Flags (Decision support only — not a diagnosis)</h4>
          {longitudinal.exercises.map(ex => {
            const chartData = ex.series.map(pt => ({
              ...pt,
              label: new Date(pt.date).toLocaleDateString()
            }));
            const a = ex.analysis;
            return (
              <div key={ex.exercise_id} style={{ border: '1px solid #ccc', padding: '12px', marginBottom: '15px' }}>
                <h5>{ex.exercise_name} — Flag: {a.flag}</h5>
                <p>{a.message}</p>
                {a.numbers && (
                  <p style={{ fontSize: '0.9em' }}>
                    Window: {a.numbers.window_size} | ROM slope: {a.numbers.rom_slope ?? 'n/a'} | Form slope: {a.numbers.form_slope ?? 'n/a'} | Pain slope: {a.numbers.pain_slope ?? 'n/a'}
                  </p>
                )}
                <div style={{ width: '100%', height: 240 }}>
                  <ResponsiveContainer>
                    <LineChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="label" />
                      <YAxis yAxisId="left" />
                      <YAxis yAxisId="right" orientation="right" domain={[0, 10]} />
                      <Tooltip />
                      <Legend />
                      <Line yAxisId="left" type="monotone" dataKey="rom_deg" name="ROM (deg)" stroke="#2563eb" />
                      <Line yAxisId="left" type="monotone" dataKey="form_score" name="Form (%)" stroke="#16a34a" />
                      <Line yAxisId="right" type="monotone" dataKey="pain_rating" name="Pain (0-10)" stroke="#dc2626" />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <h4>Session History</h4>
      {sessions.length === 0 ? (
        <p>No sessions recorded yet.</p>
      ) : (
        <table style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: '2px solid #ccc' }}>
              <th>Date</th>
              <th>Exercise</th>
              <th>Reps</th>
              <th>Form Score</th>
              <th>Confidence</th>
              <th>Pain (0-10)</th>
            </tr>
          </thead>
          <tbody>
            {sessions.map(s => (
              <tr key={s._id} style={{ borderBottom: '1px solid #eee' }}>
                <td style={{ padding: '8px 0' }}>{new Date(s.createdAt).toLocaleDateString()} {new Date(s.createdAt).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</td>
                <td>{s.exercise_id?.name || 'Unknown'}</td>
                <td>{s.reps_completed}</td>
                <td style={{ color: s.form_score < 70 ? 'red' : 'green' }}>{s.form_score}%</td>
                <td style={{ color: isLowConfidenceSession(s) ? 'red' : 'inherit' }}>
                  {s.confidence != null ? `${Math.round(s.confidence * 100)}%` : 'n/a'}
                  {isLowConfidenceSession(s) ? ' (Low confidence warning)' : ''}
                </td>
                <td style={{ color: s.pain_rating > 5 ? 'red' : 'inherit' }}>{s.pain_rating}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {selfGuidedSessions.length > 0 && (
        <div style={{ marginTop: '20px' }}>
          <h4>Self-Guided History (excluded from adherence)</h4>
          <table style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '2px solid #ccc' }}>
                <th>Date</th>
                <th>Exercise</th>
                <th>Reps</th>
                <th>Form Score</th>
                <th>Pain (0-10)</th>
              </tr>
            </thead>
            <tbody>
              {selfGuidedSessions.map(s => (
                <tr key={s._id} style={{ borderBottom: '1px solid #eee' }}>
                  <td>{new Date(s.createdAt).toLocaleDateString()}</td>
                  <td>{s.exercise_id?.name || 'Unknown'}</td>
                  <td>{s.reps_completed}</td>
                  <td>{s.form_score}%</td>
                  <td>{s.pain_rating}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
