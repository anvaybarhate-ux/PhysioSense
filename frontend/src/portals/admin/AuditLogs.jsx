import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { API_BASE_URL } from '../../config/api';

export default function AuditLogs() {
  const { token } = useAuth();
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const limit = 50;

  useEffect(() => {
    fetchLogs(page);
  }, [token, page]);

  const fetchLogs = async (currentPage) => {
    try {
      setLoading(true);
      const res = await fetch(`${API_BASE_URL}/api/admin/audit-logs?page=${currentPage}&limit=${limit}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || 'Failed to fetch logs');
      setLogs(data.data);
      setTotal(data.total);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (loading && logs.length === 0) return <div>Loading logs...</div>;
  if (error) return <div style={{ color: 'red' }}>Error: {error}</div>;

  const totalPages = Math.ceil(total / limit);

  return (
    <div>
      <h3>Audit Logs</h3>
      <table style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse', fontSize: '0.9em' }}>
        <thead>
          <tr style={{ borderBottom: '2px solid #ccc', background: '#f9f9f9' }}>
            <th style={{ padding: '8px' }}>Timestamp</th>
            <th style={{ padding: '8px' }}>Actor</th>
            <th style={{ padding: '8px' }}>Action</th>
            <th style={{ padding: '8px' }}>Target Type</th>
            <th style={{ padding: '8px' }}>Target ID</th>
          </tr>
        </thead>
        <tbody>
          {logs.map(log => (
            <tr key={log._id} style={{ borderBottom: '1px solid #eee' }}>
              <td style={{ padding: '8px' }}>{new Date(log.timestamp).toLocaleString()}</td>
              <td style={{ padding: '8px' }}>{log.actor_id?.name || 'Unknown'} ({log.actor_id?.role || '?'})</td>
              <td style={{ padding: '8px' }}><strong>{log.action}</strong></td>
              <td style={{ padding: '8px' }}>{log.target_type}</td>
              <td style={{ padding: '8px', fontFamily: 'monospace' }}>{log.target_id}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div style={{ marginTop: '20px', display: 'flex', gap: '10px', alignItems: 'center' }}>
        <button disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
        <span>Page {page} of {totalPages === 0 ? 1 : totalPages}</span>
        <button disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Next</button>
      </div>
    </div>
  );
}
