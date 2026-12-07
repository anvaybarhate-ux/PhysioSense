import React, { useEffect, useRef, useState } from 'react';
import AgoraRTC from 'agora-rtc-sdk-ng';
import { useAuth } from '../../context/AuthContext';
import { API_BASE_URL } from '../../config/api';

export default function VideoCallRoom({ room, onLeave }) {
  const { token } = useAuth();
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const clientRef = useRef(null);
  const tracksRef = useRef({ audio: null, video: null });

  const [joined, setJoined] = useState(false);
  const [muted, setMuted] = useState(false);
  const [remoteConnected, setRemoteConnected] = useState(false);
  const [error, setError] = useState('');

  const releaseTracksAndLeave = async () => {
    const { audio, video } = tracksRef.current;
    if (audio) {
      audio.stop();
      audio.close();
    }
    if (video) {
      video.stop();
      video.close();
    }
    tracksRef.current = { audio: null, video: null };

    if (clientRef.current) {
      try {
        await clientRef.current.leave();
      } catch {
        // ignore cleanup errors
      }
      clientRef.current = null;
    }
  };

  useEffect(() => {
    let cancelled = false;

    const joinCall = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/calls/token`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({ room_id: room._id })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error?.message || 'Failed to get call token');
        if (cancelled) return;

        const client = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' });
        clientRef.current = client;

        client.on('user-published', async (user, mediaType) => {
          await client.subscribe(user, mediaType);
          if (mediaType === 'video' && remoteVideoRef.current) {
            user.videoTrack?.play(remoteVideoRef.current);
            setRemoteConnected(true);
          }
          if (mediaType === 'audio') {
            user.audioTrack?.play();
          }
        });

        client.on('user-unpublished', (_user, mediaType) => {
          if (mediaType === 'video') setRemoteConnected(false);
        });

        client.on('user-left', () => {
          setRemoteConnected(false);
        });

        await client.join(data.appId, data.channelName, data.token, data.uid);
        if (cancelled) {
          await releaseTracksAndLeave();
          return;
        }

        const [audioTrack, videoTrack] = await AgoraRTC.createMicrophoneAndCameraTracks();
        if (cancelled) {
          audioTrack.stop();
          audioTrack.close();
          videoTrack.stop();
          videoTrack.close();
          await releaseTracksAndLeave();
          return;
        }

        tracksRef.current = { audio: audioTrack, video: videoTrack };
        if (localVideoRef.current) {
          videoTrack.play(localVideoRef.current);
        }
        await client.publish([audioTrack, videoTrack]);
        setJoined(true);
      } catch (err) {
        if (!cancelled) setError(err.message || 'Unable to join video call');
      }
    };

    if (token && room?._id) joinCall();

    return () => {
      cancelled = true;
      releaseTracksAndLeave();
    };
  }, [token, room?._id]);

  const toggleMute = async () => {
    const audioTrack = tracksRef.current.audio;
    if (!audioTrack) return;
    const nextMuted = !muted;
    await audioTrack.setEnabled(!nextMuted);
    setMuted(nextMuted);
  };

  const handleHangUp = async () => {
    try {
      await fetch(`${API_BASE_URL}/api/calls/${room._id}/end`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
    } catch {
      // still release local media
    }
    await releaseTracksAndLeave();
    onLeave?.();
  };

  return (
    <div style={{ padding: '20px', border: '1px solid #999' }}>
      <h3>Video Consultation Room</h3>
      {error && <p style={{ color: 'red' }}>Error: {error}</p>}
      <p>Status: {joined ? (remoteConnected ? 'Connected' : 'Waiting for other participant...') : 'Connecting...'}</p>

      <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', marginBottom: '12px' }}>
        <div>
          <div>Local Video</div>
          <div ref={localVideoRef} style={{ width: '320px', height: '240px', background: '#111' }} />
        </div>
        <div>
          <div>Remote Video</div>
          <div ref={remoteVideoRef} style={{ width: '320px', height: '240px', background: '#111' }} />
        </div>
      </div>

      <div style={{ display: 'flex', gap: '10px' }}>
        <button type="button" onClick={toggleMute} disabled={!joined}>
          {muted ? 'Unmute' : 'Mute'}
        </button>
        <button type="button" onClick={handleHangUp}>
          Hang Up
        </button>
      </div>
    </div>
  );
}
