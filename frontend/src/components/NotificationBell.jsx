import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { API_BASE_URL } from '../config/api';

export default function NotificationBell() {
  const { token } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);

  const loadNotifications = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/notifications`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setNotifications(data.notifications || []);
        setUnreadCount(data.unread_count || 0);
      }
    } catch (err) {
      console.error('Failed to fetch notifications', err);
    }
  };

  useEffect(() => {
    if (token) loadNotifications();
  }, [token]);

  const markRead = async (id) => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/notifications/${id}/read`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setNotifications(prev => prev.map(n => (n._id === id ? { ...n, read: true } : n)));
        setUnreadCount(prev => Math.max(0, prev - 1));
      }
    } catch (err) {
      console.error('Failed to mark notification read', err);
    }
  };

  return (
    <span style={{ marginRight: '15px' }}>
      <button type="button" onClick={() => { setOpen(!open); if (!open) loadNotifications(); }}>
        Notifications ({unreadCount})
      </button>
      {open && (
        <div style={{ border: '1px solid #999', background: '#fff', padding: '10px', marginTop: '8px' }}>
          <strong>Notifications</strong>
          {notifications.length === 0 ? (
            <p>No notifications.</p>
          ) : (
            <ul>
              {notifications.map(n => (
                <li key={n._id} style={{ fontWeight: n.read ? 'normal' : 'bold', marginBottom: '6px' }}>
                  {n.message} ({new Date(n.created_at).toLocaleDateString()}){' '}
                  {!n.read && (
                    <button type="button" onClick={() => markRead(n._id)}>Mark as read</button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </span>
  );
}
