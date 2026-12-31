import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Download, Mic, Monitor, Pause, Play, Square, Trash2, Video } from 'lucide-react';
import { wbBtnPrimaryCls, wbBtnSecondaryCls, wbSegBtnCls, wbSegmentedCls } from './WorkbenchPrimitives';

type RecMode = 'screen' | 'camera' | 'audio';

function formatElapsed(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function RecorderStudio() {
  const [mode, setMode] = useState<RecMode>('screen');
  const [includeMic, setIncludeMic] = useState(true);
  const [status, setStatus] = useState<'idle' | 'recording' | 'paused'>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState('');
  const [recordingUrl, setRecordingUrl] = useState<string | null>(null);
  const [recordingMime, setRecordingMime] = useState('video/webm');
  const [snapshotUrl, setSnapshotUrl] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);

  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const extraStreamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const cleanupStreams = useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    extraStreamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    extraStreamRef.current = null;
    if (videoPreviewRef.current) {
      videoPreviewRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      cleanupStreams();
      if (recordingUrl) URL.revokeObjectURL(recordingUrl);
      if (snapshotUrl) URL.revokeObjectURL(snapshotUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startWaveform = (stream: MediaStream) => {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx || !waveCanvasRef.current) return;
    const ctx = new AudioCtx();
    audioCtxRef.current = ctx;
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);
    const canvas = waveCanvasRef.current;
    const cctx = canvas.getContext('2d')!;

    const draw = () => {
      rafRef.current = requestAnimationFrame(draw);
      analyser.getByteFrequencyData(data);
      cctx.clearRect(0, 0, canvas.width, canvas.height);
      const bars = 48;
      const barW = canvas.width / bars;
      for (let i = 0; i < bars; i++) {
        const v = data[i % data.length] / 255;
        const h = Math.max(4, v * (canvas.height - 16));
        cctx.fillStyle = v > 0.65 ? '#F09BCB' : '#7654F6';
        cctx.fillRect(i * barW + 2, (canvas.height - h) / 2, Math.max(2, barW - 4), h);
      }
    };
    draw();
  };

  const beginMediaRecorder = (stream: MediaStream, preferAudio: boolean) => {
    const candidates = preferAudio
      ? ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg']
      : ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    const mimeType = candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
    const rec = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    recorderRef.current = rec;
    chunksRef.current = [];

    rec.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
    };
    rec.onstop = () => {
      const actualMime = rec.mimeType || (preferAudio ? 'audio/webm' : 'video/webm');
      const blob = new Blob(chunksRef.current, { type: actualMime });
      if (recordingUrl) URL.revokeObjectURL(recordingUrl);
      setRecordingUrl(URL.createObjectURL(blob));
      setRecordingMime(actualMime);
      setStatus('idle');
      cleanupStreams();
    };

    rec.start(250);
    setStatus('recording');
    setElapsed(0);
    timerRef.current = window.setInterval(() => setElapsed((e) => e + 1), 1000);
  };

  const handleStart = async () => {
    setError('');
    try {
      if (mode === 'screen') {
        if (!navigator.mediaDevices?.getDisplayMedia) {
          setError('Screen recording is not supported on this browser or device.');
          return;
        }
        const displayStream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: 30 },
          audio: true,
        });
        let finalStream = displayStream;
        if (includeMic && navigator.mediaDevices.getUserMedia) {
          try {
            const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
            extraStreamRef.current = mic;
            finalStream = new MediaStream([...displayStream.getTracks(), ...mic.getAudioTracks()]);
          } catch {
            // Continue without mic if denied
          }
        }
        streamRef.current = finalStream;
        if (videoPreviewRef.current) {
          videoPreviewRef.current.srcObject = finalStream;
          await videoPreviewRef.current.play().catch(() => {});
        }
        displayStream.getVideoTracks()[0]?.addEventListener('ended', () => {
          if (recorderRef.current && recorderRef.current.state !== 'inactive') {
            recorderRef.current.stop();
          }
        });
        beginMediaRecorder(finalStream, false);
      } else if (mode === 'camera') {
        let cam = streamRef.current;
        if (!cam) {
          cam = await navigator.mediaDevices.getUserMedia({ video: true, audio: includeMic });
          streamRef.current = cam;
          setCameraActive(true);
          if (videoPreviewRef.current) {
            videoPreviewRef.current.srcObject = cam;
            await videoPreviewRef.current.play().catch(() => {});
          }
        }
        beginMediaRecorder(cam, false);
      } else {
        const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = mic;
        startWaveform(mic);
        beginMediaRecorder(mic, true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Permission was denied or no capture device is available.');
      cleanupStreams();
    }
  };

  const handleOpenCameraPreview = async () => {
    setError('');
    try {
      const cam = await navigator.mediaDevices.getUserMedia({ video: true, audio: includeMic });
      streamRef.current = cam;
      setCameraActive(true);
      if (videoPreviewRef.current) {
        videoPreviewRef.current.srcObject = cam;
        await videoPreviewRef.current.play().catch(() => {});
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not access webcam.');
    }
  };

  const handleTakePhoto = () => {
    const v = videoPreviewRef.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement('canvas');
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext('2d')!.drawImage(v, 0, 0);
    c.toBlob((b) => {
      if (!b) return;
      if (snapshotUrl) URL.revokeObjectURL(snapshotUrl);
      setSnapshotUrl(URL.createObjectURL(b));
    }, 'image/png');
  };

  const handlePauseToggle = () => {
    const rec = recorderRef.current;
    if (!rec) return;
    if (rec.state === 'recording') {
      rec.pause();
      setStatus('paused');
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    } else if (rec.state === 'paused') {
      rec.resume();
      setStatus('recording');
      timerRef.current = window.setInterval(() => setElapsed((e) => e + 1), 1000);
    }
  };

  const handleStop = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    } else {
      cleanupStreams();
      setStatus('idle');
    }
  };

  const switchMode = (next: RecMode) => {
    if (status !== 'idle') return;
    cleanupStreams();
    setMode(next);
    setError('');
  };

  return (
    <div className="space-y-6">
      {/* Mode bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className={wbSegmentedCls}>
          <button
            type="button"
            disabled={status !== 'idle'}
            onClick={() => switchMode('screen')}
            className={`${wbSegBtnCls(mode === 'screen')} inline-flex items-center gap-1.5`}
          >
            <Monitor className="w-3.5 h-3.5" /> Screen
          </button>
          <button
            type="button"
            disabled={status !== 'idle'}
            onClick={() => switchMode('camera')}
            className={`${wbSegBtnCls(mode === 'camera')} inline-flex items-center gap-1.5`}
          >
            <Video className="w-3.5 h-3.5" /> Camera Booth
          </button>
          <button
            type="button"
            disabled={status !== 'idle'}
            onClick={() => switchMode('audio')}
            className={`${wbSegBtnCls(mode === 'audio')} inline-flex items-center gap-1.5`}
          >
            <Mic className="w-3.5 h-3.5" /> Voice Audio
          </button>
        </div>

        {mode !== 'audio' && (
          <label className="inline-flex items-center gap-2 text-xs text-[var(--aa-text)] cursor-pointer">
            <input
              type="checkbox"
              checked={includeMic}
              disabled={status !== 'idle'}
              onChange={(e) => setIncludeMic(e.target.checked)}
              className="w-4 h-4 accent-[#7654F6]"
            />
            Include microphone audio
          </label>
        )}
      </div>

      {error && (
        <div className="px-4 py-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Capture Stage */}
      <div className="rounded-2xl border border-[var(--aa-border)] bg-[#090811] text-[#F8F7FF] overflow-hidden">
        <div className="relative min-h-[280px] sm:min-h-[360px] flex flex-col items-center justify-center p-6">
          {mode === 'audio' ? (
            <div className="w-full max-w-xl space-y-5 text-center">
              <div className="w-16 h-16 mx-auto rounded-full bg-[#7654F6]/20 border border-[#7654F6]/40 flex items-center justify-center">
                <Mic className={`w-7 h-7 text-[#A78BFA] ${status === 'recording' ? 'animate-pulse' : ''}`} />
              </div>
              <canvas ref={waveCanvasRef} width={600} height={110} className="w-full h-24 rounded-xl bg-[#100D1C]" />
              <div className="font-mono text-3xl font-bold tracking-wider">{formatElapsed(elapsed)}</div>
            </div>
          ) : (
            <>
              <video
                ref={videoPreviewRef}
                muted
                playsInline
                className={`w-full max-h-[420px] rounded-xl bg-black object-contain ${
                  status === 'idle' && !cameraActive ? 'hidden' : 'block'
                }`}
              />
              {status === 'idle' && !cameraActive && (
                <div className="text-center space-y-3 py-10">
                  <div className="w-14 h-14 mx-auto rounded-2xl bg-[#7654F6]/20 border border-[#7654F6]/30 flex items-center justify-center text-[#A78BFA]">
                    {mode === 'screen' ? <Monitor className="w-6 h-6" /> : <Camera className="w-6 h-6" />}
                  </div>
                  <p className="text-sm font-medium">
                    {mode === 'screen' ? 'Ready to capture your screen, window, or tab' : 'Ready to open your webcam booth'}
                  </p>
                  <p className="text-xs text-[#A5A0BE] max-w-sm mx-auto">
                    Recordings are encoded locally using your browser&apos;s MediaRecorder and never uploaded to any server.
                  </p>
                </div>
              )}
            </>
          )}

          {status !== 'idle' && mode !== 'audio' && (
            <div className="absolute top-4 left-4 inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/75 border border-white/15 text-xs font-mono">
              <span className={`w-2 h-2 rounded-full ${status === 'recording' ? 'bg-rose-500 animate-pulse' : 'bg-amber-400'}`} />
              {status === 'recording' ? 'REC' : 'PAUSED'} · {formatElapsed(elapsed)}
            </div>
          )}
        </div>

        {/* Transport Controls */}
        <div className="px-6 py-4 bg-[#100D1C] border-t border-white/10 flex flex-wrap items-center justify-center gap-2.5">
          {status === 'idle' ? (
            <>
              {mode === 'camera' && !cameraActive && (
                <button type="button" onClick={handleOpenCameraPreview} className={wbBtnSecondaryCls}>
                  <Camera className="w-4 h-4" /> Enable Camera
                </button>
              )}
              {mode === 'camera' && cameraActive && (
                <button type="button" onClick={handleTakePhoto} className={wbBtnSecondaryCls}>
                  <Camera className="w-4 h-4" /> Take Photo
                </button>
              )}
              <button type="button" onClick={handleStart} className={wbBtnPrimaryCls}>
                {mode === 'audio' ? <Mic className="w-4 h-4" /> : <Video className="w-4 h-4" />} Start Recording
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={handlePauseToggle} className={wbBtnSecondaryCls}>
                {status === 'recording' ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                {status === 'recording' ? 'Pause' : 'Resume'}
              </button>
              <button
                type="button"
                onClick={handleStop}
                className="inline-flex items-center gap-1.5 h-10 px-4 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-sm font-medium cursor-pointer"
              >
                <Square className="w-4 h-4 fill-current" /> Stop &amp; Save
              </button>
            </>
          )}
        </div>
      </div>

      {/* Snapshot Preview */}
      {snapshotUrl && (
        <div className="rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-surface)] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[var(--aa-text)]">Captured Photo</h3>
            <div className="flex items-center gap-2">
              <a href={snapshotUrl} download={`aahora-camera-${Date.now()}.png`} className={wbBtnPrimaryCls}>
                <Download className="w-3.5 h-3.5" /> Download PNG
              </a>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(snapshotUrl);
                  setSnapshotUrl(null);
                }}
                className={wbBtnSecondaryCls}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <img src={snapshotUrl} alt="Captured webcam snapshot" className="max-h-72 rounded-xl border border-[var(--aa-border)]" />
        </div>
      )}

      {/* Recorded Output */}
      {recordingUrl && (
        <div className="rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-surface)] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[var(--aa-text)]">Recording Ready</h3>
              <p className="text-xs text-[var(--aa-muted)]">
                Format: {recordingMime} · Duration: {formatElapsed(elapsed)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <a
                href={recordingUrl}
                download={`aahora-${mode}-${Date.now()}.webm`}
                className={wbBtnPrimaryCls}
              >
                <Download className="w-3.5 h-3.5" /> Download WebM
              </a>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(recordingUrl);
                  setRecordingUrl(null);
                }}
                className={wbBtnSecondaryCls}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {recordingMime.startsWith('audio/') ? (
            <audio src={recordingUrl} controls className="w-full" />
          ) : (
            <video src={recordingUrl} controls className="w-full max-h-[420px] rounded-xl bg-black" />
          )}
        </div>
      )}
    </div>
  );
}
