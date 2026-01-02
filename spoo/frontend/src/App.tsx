import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Activity,
  AlertTriangle,
  Compass,
  History,
  Navigation,
  Zap,
  LogOut,
  Square,
  Upload,
  Video,
  X,
  Info,
  Clock,
  User as UserIcon
} from 'lucide-react';
import {
  XAxis,
  YAxis,
  CartesianGrid,
  ResponsiveContainer,
  AreaChart,
  Area,
  Tooltip
} from 'recharts';
import axios from 'axios';
import Auth from './Auth';

// --- Types ---
interface TelemetryData {
  time: string;
  angle: number;
}

interface FrameData {
  edges: string;
  roi: string;
  detection: string;
}

interface UserSession {
  id: string;
  userName: string;
  loginTime: string;
  logoutTime: string;
  duration: string;
}

// --- Components ---
const Gauge = ({ angle, direction }: { angle: number, direction: string }) => {
  const radius = 80;
  const circumference = 2 * Math.PI * radius;
  const normalizedAngle = Math.max(-90, Math.min(90, angle));
  const percentage = (normalizedAngle + 90) / 180;
  const offset = circumference - (percentage * circumference);

  return (
    <div className="gauge-container">
      <svg className="gauge-svg" viewBox="0 0 200 200" style={{ filter: 'drop-shadow(0 0 10px rgba(59, 130, 246, 0.5))' }}>
        <circle className="gauge-track" cx="100" cy="100" r={radius} />
        <circle
          className="gauge-fill"
          cx="100" cy="100" r={radius}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{
            stroke: direction === 'Straight' ? 'var(--accent-green)' :
              direction === 'Left' ? 'var(--accent-blue)' : 'var(--accent-cyan)'
          }}
        />
        <line
          x1="100" y1="100" x2="100" y2="30"
          stroke="white" strokeWidth="6" strokeLinecap="round"
          style={{
            transform: `rotate(${angle}deg)`,
            transformOrigin: 'center',
            transition: 'transform 0.1s linear'
          }}
        />
        <circle cx="100" cy="100" r="10" fill="#fff" />
      </svg>
      <div className="gauge-text">
        <span className="angle-value" style={{ textShadow: '0 0 10px rgba(255,255,255,0.5)' }}>{Math.abs(Math.round(angle))}°</span>
        <span className="angle-unit">{direction}</span>
      </div>
    </div>
  );
};

const StatCard = ({ icon: Icon, label, value, color }: any) => (
  <div className="glass card neon-border-blue" style={{ flex: 1, padding: '16px' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
      <div style={{ padding: '10px', borderRadius: '12px', background: `${color}20`, color }}>
        <Icon size={22} />
      </div>
      <div>
        <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '1px' }}>{label}</div>
        <div style={{ fontSize: '1.4rem', fontWeight: '800', fontFamily: 'var(--font-display)' }}>{value}</div>
      </div>
    </div>
  </div>
);

// --- Main App Component ---

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [currentUser, setCurrentUser] = useState<string>('');
  const [loginTimestamp, setLoginTimestamp] = useState<number>(0);
  const [sessionHistory, setSessionHistory] = useState<UserSession[]>([]);

  const [isLive, setIsLive] = useState(false);
  const [mediaType, setMediaType] = useState<'webcam' | 'video' | 'image' | null>(null);
  const [angle, setAngle] = useState(0);
  const [direction, setDirection] = useState('Straight');
  const [confidence, setConfidence] = useState(0);
  const [telemetry, setTelemetry] = useState<TelemetryData[]>([]);
  const [frames, setFrames] = useState<FrameData | null>(null);
  const [wsStatus, setWsStatus] = useState<'connected' | 'disconnected' | 'connecting'>('disconnected');

  // Modal States
  const [showActivityLog, setShowActivityLog] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const frameIdRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const isLiveRef = useRef(false);
  const mediaTypeRef = useRef<'webcam' | 'video' | 'image' | null>(null);

  const connectWebSocket = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) return;
    setWsStatus('connecting');
    const ws = new WebSocket('ws://localhost:8000/ws-steering');

    ws.onopen = () => setWsStatus('connected');
    ws.onclose = () => {
      setWsStatus('disconnected');
      setTimeout(connectWebSocket, 2000);
    };

    ws.onmessage = (event) => {
      if (!isLiveRef.current && mediaTypeRef.current !== 'image') return;

      const data = JSON.parse(event.data);
      setAngle(data.angle);
      setDirection(data.direction);
      setConfidence(data.confidence);
      setFrames(data.visualization);

      setTelemetry(prev => {
        const newEntry = { time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }), angle: data.angle };
        const updated = [...prev, newEntry];
        return updated.slice(-40);
      });
    };
    wsRef.current = ws;
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      connectWebSocket();
    }
    return () => {
      stopProcessing();
      if (wsRef.current) wsRef.current.close();
    };
  }, [isAuthenticated, connectWebSocket]);

  const handleLogin = (name: string) => {
    setCurrentUser(name);
    setLoginTimestamp(Date.now());
    setIsAuthenticated(true);
  };

  const calculateDuration = (startTime: number, endTime: number) => {
    const diff = endTime - startTime;
    const minutes = Math.floor(diff / 60000);
    const seconds = Math.floor((diff % 60000) / 1000);
    return `${minutes}m ${seconds}s`;
  };

  const handleLogout = () => {
    const endTime = Date.now();
    const newSession: UserSession = {
      id: Math.random().toString(36).substr(2, 9),
      userName: currentUser,
      loginTime: new Date(loginTimestamp).toLocaleTimeString(),
      logoutTime: new Date(endTime).toLocaleTimeString(),
      duration: calculateDuration(loginTimestamp, endTime)
    };

    setSessionHistory(prev => [newSession, ...prev]);
    stopProcessing();
    setIsAuthenticated(false);
    setCurrentUser('');
    setLoginTimestamp(0);
  };

  const sendFrames = useCallback(() => {
    if (isLive && videoRef.current && canvasRef.current && wsRef.current?.readyState === WebSocket.OPEN) {
      if (!videoRef.current.paused) {
        const context = canvasRef.current.getContext('2d', { alpha: false });
        if (context) {
          context.drawImage(videoRef.current, 0, 0, 480, 360);
          const frame = canvasRef.current.toDataURL('image/jpeg', 0.5);
          wsRef.current.send(frame);
        }
      }
    }
    frameIdRef.current = requestAnimationFrame(sendFrames);
  }, [isLive]);

  useEffect(() => {
    if (isLive) {
      frameIdRef.current = requestAnimationFrame(sendFrames);
    } else {
      if (frameIdRef.current) cancelAnimationFrame(frameIdRef.current);
    }
    return () => {
      if (frameIdRef.current) cancelAnimationFrame(frameIdRef.current);
    }
  }, [isLive, sendFrames]);

  const startWebcam = async () => {
    stopProcessing();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, frameRate: { ideal: 30 } }
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.onloadedmetadata = () => {
          videoRef.current?.play();
          setMediaType('webcam');
          mediaTypeRef.current = 'webcam';
          setIsLive(true);
          isLiveRef.current = true;
        };
      }
    } catch (err) {
      console.error("Error accessing camera:", err);
      alert("Please allow camera access to use the live feed.");
    }
  };

  const stopProcessing = () => {
    setIsLive(false);
    isLiveRef.current = false;
    mediaTypeRef.current = null;

    if (frameIdRef.current) {
      cancelAnimationFrame(frameIdRef.current);
      frameIdRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
      videoRef.current.src = "";
    }
    setMediaType(null);
    setAngle(0);
    setConfidence(0);
    setDirection('Straight');
    setFrames(null);
    setTelemetry([]);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    stopProcessing();

    if (file.type.startsWith('image/')) {
      setMediaType('image');
      mediaTypeRef.current = 'image';
      const formData = new FormData();
      formData.append('file', file);
      try {
        const res = await axios.post('http://localhost:8000/process-frame', formData);
        const data = res.data;
        setAngle(data.angle);
        setDirection(data.direction);
        setConfidence(data.confidence);
        setFrames(data.visualization);
        setTelemetry(prev => [...prev, { time: new Date().toLocaleTimeString(), angle: data.angle }].slice(-40));
      } catch (err) {
        console.error("Upload error:", err);
        alert("Error processing image. Make sure server is running.");
      }
    } else if (file.type.startsWith('video/')) {
      const url = URL.createObjectURL(file);
      setMediaType('video');
      mediaTypeRef.current = 'video';
      if (videoRef.current) {
        videoRef.current.src = url;
        videoRef.current.onloadedmetadata = () => {
          videoRef.current?.play();
          setIsLive(true);
          isLiveRef.current = true;
        };
      }
    }
  };

  if (!isAuthenticated) {
    return <Auth onLogin={handleLogin} />;
  }

  return (
    <div className="app-container">
      {/* Header */}
      <nav className="glass" style={{ margin: '16px', padding: '16px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{ background: 'var(--accent-blue)', padding: '10px', borderRadius: '12px', boxShadow: '0 0 15px rgba(59, 130, 246, 0.5)' }}>
            <Navigation className="pulse" style={{ color: '#fff' }} size={24} />
          </div>
          <div>
            <h1 className="title-display" style={{ fontSize: '1.4rem', fontWeight: '900' }}>AEGIS DRIVE</h1>
            <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: '500' }}>AI STEERING INTELLIGENCE</p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '20px', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
            <UserIcon size={16} /> <span>{currentUser}</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{
              fontSize: '0.7rem',
              background: (wsStatus === 'connected' && (isLive || mediaType === 'image')) ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)',
              color: (wsStatus === 'connected' && (isLive || mediaType === 'image')) ? 'var(--accent-green)' : 'var(--accent-red)',
              padding: '6px 14px',
              borderRadius: '30px',
              border: '1px solid currentColor',
              fontWeight: '700',
              display: 'flex',
              alignItems: 'center',
              gap: '8px'
            }}>
              <span className={`status-dot ${(wsStatus === 'connected' && (isLive || mediaType === 'image')) ? 'pulse' : ''}`} style={{ background: (wsStatus === 'connected' && (isLive || mediaType === 'image')) ? 'var(--accent-green)' : 'var(--accent-red)' }}></span>
              {(wsStatus === 'connected' && (isLive || mediaType === 'image')) ? 'CONNECTED' : 'STANDBY'}
            </span>
          </div>

          <button
            onClick={() => setShowActivityLog(true)}
            title="Telemetry Activity"
            style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center' }}
          >
            <Activity size={20} className={showActivityLog ? 'text-blue' : ''} />
          </button>

          <button
            onClick={() => setShowHistory(true)}
            title="Session History"
            style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center' }}
          >
            <Clock size={20} className={showHistory ? 'text-blue' : ''} />
          </button>

          <button
            onClick={handleLogout}
            title="Log Out"
            style={{
              background: 'rgba(239, 68, 68, 0.15)',
              border: '1px solid rgba(239, 68, 68, 0.3)',
              color: 'var(--accent-red)',
              padding: '10px',
              borderRadius: '12px',
              cursor: 'pointer',
              transition: 'all 0.3s ease'
            }}
          >
            <LogOut size={20} />
          </button>
        </div>
      </nav>

      <main className="dashboard-grid h-full">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          <section className="glass card" style={{ padding: '0', overflow: 'hidden', position: 'relative' }}>
            <div className="video-preview" style={{ borderBottom: 'none', borderRadius: '16px 16px 0 0' }}>
              <video ref={videoRef} style={{ width: '100%', height: '100%', objectFit: 'cover' }} muted playsInline loop />
              <canvas ref={canvasRef} width="480" height="360" style={{ display: 'none' }} />

              <div className="video-overlay" style={{ background: 'rgba(59, 130, 246, 0.4)', top: '15px', left: '15px', borderRadius: '8px' }}>
                {mediaType?.toUpperCase() || 'IDLE'}
              </div>

              <div style={{ position: 'absolute', bottom: '20px', right: '20px', textAlign: 'right', pointerEvents: 'none' }}>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: '2rem', fontWeight: '900', color: '#fff', textShadow: '2px 2px 10px rgba(0,0,0,0.8)' }}>
                  {direction}
                </div>
                <div style={{ fontSize: '0.9rem', color: 'var(--accent-green)', fontWeight: 'bold' }}>
                  ACCURACY: {confidence}%
                </div>
              </div>
            </div>

            <div style={{ padding: '20px', display: 'flex', gap: '16px', background: 'rgba(0,0,0,0.4)', backdropFilter: 'blur(10px)', borderTop: '1px solid var(--glass-border)' }}>
              <button
                onClick={startWebcam}
                className="glass"
                style={{ flex: 1, padding: '14px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', color: 'var(--accent-blue)', fontWeight: '700', cursor: 'pointer', border: '1px solid rgba(59, 130, 246, 0.3)' }}
              >
                <Video size={20} /> LIVE CAMERA
              </button>

              <label className="glass" style={{ flex: 1, padding: '14px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', color: 'var(--accent-orange)', fontWeight: '700', cursor: 'pointer', border: '1px solid rgba(245, 158, 11, 0.3)' }}>
                <Upload size={20} /> UPLOAD FILE
                <input type="file" onChange={handleFileUpload} style={{ display: 'none' }} accept="image/*,video/*" />
              </label>

              <button
                onClick={stopProcessing}
                style={{ padding: '14px 28px', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid var(--accent-red)', color: 'var(--accent-red)', borderRadius: '12px', fontWeight: '800', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '10px' }}
              >
                <Square size={20} fill="currentColor" /> STOP
              </button>
            </div>
          </section>

          <section className="glass card">
            <h3 className="title-display" style={{ fontSize: '1rem', color: 'var(--accent-cyan)' }}><Zap size={18} /> PIPELINE STREAMS</h3>
            <div className="comparison-grid" style={{ marginTop: '16px' }}>
              <div className="mini-frame" style={{ position: 'relative' }}>
                <div className="video-overlay" style={{ fontSize: '0.65rem', background: 'rgba(0,0,0,0.8)', padding: '4px 8px' }}>EDGE DETECTOR</div>
                {frames && <img src={`data:image/jpeg;base64,${frames.edges}`} alt="Edges" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />}
              </div>
              <div className="mini-frame" style={{ position: 'relative' }}>
                <div className="video-overlay" style={{ fontSize: '0.65rem', background: 'rgba(0,0,0,0.8)', padding: '4px 8px' }}>ROI MAPPING</div>
                {frames && <img src={`data:image/jpeg;base64,${frames.roi}`} alt="ROI" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />}
              </div>
              <div className="mini-frame" style={{ position: 'relative' }}>
                <div className="video-overlay" style={{ fontSize: '0.65rem', background: 'rgba(0,0,0,0.8)', padding: '4px 8px' }}>HOUGH TRANSFORM</div>
                {frames && <img src={`data:image/jpeg;base64,${frames.detection}`} alt="Detection" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />}
              </div>
              <div className="mini-frame" style={{ background: 'rgba(59, 130, 246, 0.05)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                <div style={{ color: 'var(--accent-green)', fontWeight: '900', fontSize: '1.2rem' }}>STABLE</div>
                <div style={{ fontSize: '0.6rem', color: 'var(--text-secondary)' }}>LATENCY OPTIMIZED</div>
              </div>
            </div>
          </section>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          <div style={{ display: 'flex', gap: '16px' }}>
            <StatCard icon={Compass} label="STEER ANGLE" value={`${angle.toFixed(1)}°`} color="var(--accent-blue)" />
            <StatCard icon={Activity} label="STREAM RATE" value={isLive ? "30 FPS" : "N/A"} color="var(--accent-cyan)" />
          </div>

          <section className="glass card" style={{ alignItems: 'center', justifyContent: 'center', padding: '50px 0', background: 'radial-gradient(circle at center, rgba(59, 130, 246, 0.1), transparent)' }}>
            <Gauge angle={angle} direction={direction} />
          </section>

          <section className="glass card" style={{ flex: 1, padding: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 className="title-display" style={{ fontSize: '0.9rem' }}><History size={18} /> ANGLE TELEMETRY</h3>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>RANGE: -180° TO +180°</div>
            </div>
            <div style={{ width: '100%', height: '220px' }}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={telemetry} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorAngle" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--accent-blue)" stopOpacity={0.8} />
                      <stop offset="95%" stopColor="var(--accent-blue)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2d3748" vertical={false} strokeOpacity={0.5} />
                  <XAxis dataKey="time" hide />
                  <YAxis domain={[-90, 90]} stroke="#4a5568" axisLine={false} tickLine={false} tick={{ fontSize: 10 }} />
                  <Tooltip
                    contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: '10px', boxShadow: '0 4px 20px rgba(0,0,0,0.5)' }}
                    itemStyle={{ color: 'var(--accent-blue)', fontWeight: 'bold' }}
                    labelStyle={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}
                  />
                  <Area
                    type="step"
                    dataKey="angle"
                    stroke="var(--accent-blue)"
                    strokeWidth={3}
                    fillOpacity={1}
                    fill="url(#colorAngle)"
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="glass card neon-border-red" style={{ borderLeftWidth: '6px' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '16px' }}>
              <div style={{ background: Math.abs(angle) > 30 ? 'var(--accent-red)' : 'var(--accent-green)', padding: '8px', borderRadius: '10px' }}>
                <AlertTriangle size={20} color="#fff" />
              </div>
              <div>
                <h3 className="title-display" style={{ fontSize: '0.8rem', color: '#fff', marginBottom: '4px' }}>ADAS ENGINE</h3>
                <div style={{ fontSize: '0.85rem', fontWeight: '500' }}>
                  {Math.abs(angle) > 30 ? (
                    <span style={{ color: 'var(--accent-orange)' }}>CRITICAL: EXCESSIVE STEER DETECTED</span>
                  ) : (
                    <span style={{ color: 'var(--accent-green)' }}>SAFE: OPTIMAL TRACKING STABILITY</span>
                  )}
                </div>
              </div>
            </div>
          </section>
        </div>
      </main>

      {/* Activity Log Modal */}
      {showActivityLog && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.8)', backdropFilter: 'blur(8px)' }}>
          <div className="glass card fade-in" style={{ maxWidth: '600px', width: '90%', maxHeight: '80vh', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
            <div style={{ padding: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--glass-border)' }}>
              <h2 className="title-display" style={{ fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: '12px' }}><Info size={24} /> Telemetry Logs</h2>
              <button onClick={() => setShowActivityLog(false)} style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer' }}><X size={24} /></button>
            </div>
            <div style={{ padding: '24px', overflowY: 'auto' }}>
              {telemetry.length === 0 ? (
                <p style={{ color: 'var(--text-secondary)' }}>No telemetry data recorded yet.</p>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', textAlign: 'left', borderBottom: '1px solid var(--glass-border)' }}>
                      <th style={{ padding: '12px' }}>Timestamp</th>
                      <th style={{ padding: '12px' }}>Angle</th>
                      <th style={{ padding: '12px' }}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {telemetry.map((log, idx) => (
                      <tr key={idx} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)', fontSize: '0.85rem' }}>
                        <td style={{ padding: '12px' }}>{log.time}</td>
                        <td style={{ padding: '12px', color: 'var(--accent-blue)', fontWeight: 'bold' }}>{log.angle.toFixed(2)}°</td>
                        <td style={{ padding: '12px' }}>
                          <span style={{
                            padding: '4px 8px',
                            borderRadius: '4px',
                            background: Math.abs(log.angle) > 30 ? 'rgba(239, 68, 68, 0.1)' : 'rgba(16, 185, 129, 0.1)',
                            color: Math.abs(log.angle) > 30 ? 'var(--accent-red)' : 'var(--accent-green)',
                            fontSize: '0.7rem'
                          }}>
                            {Math.abs(log.angle) > 30 ? 'WARNING' : 'NORMAL'}
                          </span>
                        </td>
                      </tr>
                    )).reverse()}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Session History Modal */}
      {showHistory && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.8)', backdropFilter: 'blur(8px)' }}>
          <div className="glass card fade-in" style={{ maxWidth: '800px', width: '95%', maxHeight: '80vh', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
            <div style={{ padding: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--glass-border)' }}>
              <h2 className="title-display" style={{ fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: '12px' }}><Clock size={24} /> User Login History</h2>
              <button onClick={() => setShowHistory(false)} style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer' }}><X size={24} /></button>
            </div>
            <div style={{ padding: '24px', overflowY: 'auto' }}>
              {sessionHistory.length === 0 ? (
                <p style={{ color: 'var(--text-secondary)', textAlign: 'center', padding: '40px' }}>No previous session history available.</p>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', textAlign: 'left', borderBottom: '1px solid var(--glass-border)' }}>
                      <th style={{ padding: '15px' }}>User Name</th>
                      <th style={{ padding: '15px' }}>Login Time</th>
                      <th style={{ padding: '15px' }}>Logout Time</th>
                      <th style={{ padding: '15px' }}>Duration</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sessionHistory.map((session) => (
                      <tr key={session.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)', fontSize: '0.9rem' }}>
                        <td style={{ padding: '15px', fontWeight: 'bold', color: 'var(--accent-blue)' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <UserIcon size={14} /> {session.userName}
                          </div>
                        </td>
                        <td style={{ padding: '15px' }}>{session.loginTime}</td>
                        <td style={{ padding: '15px' }}>{session.logoutTime}</td>
                        <td style={{ padding: '15px' }}>
                          <span style={{ color: 'var(--accent-green)', fontWeight: '600' }}>{session.duration}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      <footer style={{ padding: '24px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.75rem', fontWeight: 'bold', letterSpacing: '2px' }}>
        AEGIS DRIVE ENGINE v2.2 • REAL-TIME AI TELEMETRY • {new Date().getFullYear()}
      </footer>
    </div>
  );
}
