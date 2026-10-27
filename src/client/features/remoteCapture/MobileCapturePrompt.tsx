import { useRef, useState, useEffect } from 'react';
import { Camera, Video, Mic, FileText, Image as ImageIcon, X, Square, Play, AlertCircle, FlipHorizontal } from 'lucide-react';
import type { CaptureRequest } from '../../../shared/socketTypes.js';

interface MobileCapturePromptProps {
  request: CaptureRequest | null;
  onFileCaptured: (file: File) => void;
  onDecline: (reason?: string) => void;
}

export function MobileCapturePrompt({
  request,
  onFileCaptured,
  onDecline,
}: MobileCapturePromptProps) {
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const videoGalleryInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const documentInputRef = useRef<HTMLInputElement | null>(null);

  // Live in-browser camera stream state
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isMirrored, setIsMirrored] = useState(() => {
    try {
      const saved = localStorage.getItem('localsend_camera_mirrored');
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });
  const [cameraError, setCameraError] = useState<string | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const videoElementRef = useRef<HTMLVideoElement | null>(null);

  const toggleMirror = () => {
    setIsMirrored((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('localsend_camera_mirrored', String(next));
      } catch {}
      return next;
    });
  };

  // Live in-browser video recording state
  const [isRecordingVideo, setIsRecordingVideo] = useState(false);
  const [videoRecordSeconds, setVideoRecordSeconds] = useState(0);
  const videoMediaRecorderRef = useRef<MediaRecorder | null>(null);
  const videoChunksRef = useRef<Blob[]>([]);

  // Live in-browser voice recording state
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  // Stop camera helper
  const stopCamera = () => {
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((track) => track.stop());
      cameraStreamRef.current = null;
    }
    setIsCameraActive(false);
    setIsRecordingVideo(false);
    setCameraError(null);
  };

  // Connect stream to video element whenever camera becomes active
  useEffect(() => {
    if (isCameraActive && cameraStreamRef.current && videoElementRef.current) {
      videoElementRef.current.srcObject = cameraStreamRef.current;
      videoElementRef.current.play().catch((err) => {
        console.warn('[Camera] Autoplay rejected:', err);
      });
    }
  }, [isCameraActive]);

  // Clean up all hardware streams when component unmounts or request is dismissed
  useEffect(() => {
    return () => {
      stopCamera();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  // Voice recording timer
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isRecordingAudio) {
      interval = setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } else {
      setRecordSeconds(0);
    }
    return () => clearInterval(interval);
  }, [isRecordingAudio]);

  // Video recording timer
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isRecordingVideo) {
      interval = setInterval(() => {
        setVideoRecordSeconds((s) => s + 1);
      }, 1000);
    } else {
      setVideoRecordSeconds(0);
    }
    return () => clearInterval(interval);
  }, [isRecordingVideo]);

  if (!request) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      stopCamera();
      onFileCaptured(file);
      e.target.value = '';
    }
  };

  // Launch live camera feed (works on desktop Mac/PC webcam as well as mobile)
  const startCamera = async (withAudio = false) => {
    try {
      setCameraError(null);
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: withAudio,
      });
      cameraStreamRef.current = stream;
      setIsCameraActive(true);
    } catch (err) {
      console.warn('[Camera] getUserMedia failed, falling back to file picker:', err);
      setCameraError('Camera access unavailable or denied. Opening file picker instead.');
      if (request.mode === 'photo') {
        cameraInputRef.current?.click();
      } else if (request.mode === 'video') {
        videoInputRef.current?.click();
      }
    }
  };

  // Capture still JPEG photo from live video stream
  const capturePhoto = () => {
    if (!videoElementRef.current) return;
    const video = videoElementRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      if (isMirrored) {
        ctx.translate(canvas.width, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        if (blob) {
          const file = new File([blob], `photo_${Date.now()}.jpg`, { type: 'image/jpeg' });
          stopCamera();
          onFileCaptured(file);
        }
      }, 'image/jpeg', 0.92);
    }
  };

  // Start recording video from live stream
  const startVideoRecording = () => {
    if (!cameraStreamRef.current) return;
    videoChunksRef.current = [];
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : MediaRecorder.isTypeSupported('video/webm')
        ? 'video/webm'
        : MediaRecorder.isTypeSupported('video/mp4')
          ? 'video/mp4'
          : '';
    const recorder = mimeType
      ? new MediaRecorder(cameraStreamRef.current, { mimeType })
      : new MediaRecorder(cameraStreamRef.current);
    videoMediaRecorderRef.current = recorder;

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        videoChunksRef.current.push(e.data);
      }
    };

    recorder.onstop = () => {
      const finalMime = recorder.mimeType || 'video/webm';
      const ext = finalMime.includes('mp4') ? 'mp4' : 'webm';
      const blob = new Blob(videoChunksRef.current, { type: finalMime });
      const file = new File([blob], `video_${Date.now()}.${ext}`, { type: finalMime });
      stopCamera();
      onFileCaptured(file);
      setIsRecordingVideo(false);
    };

    recorder.start(250);
    setIsRecordingVideo(true);
    setVideoRecordSeconds(0);
  };

  // Stop recording video and finalize
  const stopVideoRecording = () => {
    if (videoMediaRecorderRef.current && videoMediaRecorderRef.current.state !== 'inactive') {
      videoMediaRecorderRef.current.stop();
    }
  };

  // Live Voice Note Recording
  const startVoiceRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunksRef.current = [];
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const finalMime = recorder.mimeType || (mimeType || 'audio/webm');
        const ext = finalMime.includes('mp4') ? 'm4a' : 'webm';
        const blob = new Blob(audioChunksRef.current, { type: finalMime });
        const file = new File([blob], `voice_note_${Date.now()}.${ext}`, { type: finalMime });
        onFileCaptured(file);
        setIsRecordingAudio(false);
      };

      recorder.start(250);
      setIsRecordingAudio(true);
    } catch {
      audioInputRef.current?.click();
    }
  };

  const stopVoiceRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const formatSeconds = (s: number) => {
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const headerIcon = request.mode === 'photo' ? (
    <Camera className="w-5 h-5" />
  ) : request.mode === 'video' ? (
    <Video className="w-5 h-5" />
  ) : request.mode === 'audio' ? (
    <Mic className="w-5 h-5" />
  ) : (
    <FileText className="w-5 h-5" />
  );

  const modeTitle = request.mode === 'photo'
    ? 'Photo Request'
    : request.mode === 'video'
      ? 'Video Clip Request'
      : request.mode === 'audio'
        ? 'Voice Note Request'
        : 'Document Request';

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200"
    >
      {/* Hidden Fallback File Inputs */}
      <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFileChange} />
      <input ref={galleryInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
      <input ref={videoInputRef} type="file" accept="video/*" capture="environment" className="hidden" onChange={handleFileChange} />
      <input ref={videoGalleryInputRef} type="file" accept="video/*" className="hidden" onChange={handleFileChange} />
      <input ref={audioInputRef} type="file" accept="audio/*" capture={true} className="hidden" onChange={handleFileChange} />
      <input ref={documentInputRef} type="file" accept="*/*" className="hidden" onChange={handleFileChange} />

      {/* Modal / Bottom Sheet Card */}
      <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200/80 overflow-hidden flex flex-col animate-in slide-in-from-bottom-6 sm:zoom-in-95 duration-200 pb-safe">
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-emerald-50 to-teal-50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs">
              {headerIcon}
            </div>
            <div>
              <h3 className="font-semibold text-slate-900 text-base">
                {modeTitle} from {request.requesterName || 'Remote Device'}
              </h3>
              <p className="text-xs text-slate-500">
                {request.mode === 'photo'
                  ? 'Snap a photo to beam over Wi-Fi'
                  : request.mode === 'video'
                    ? 'Record a video to beam over Wi-Fi'
                    : request.mode === 'audio'
                      ? 'Record voice note to beam over Wi-Fi'
                      : 'Choose document to beam over Wi-Fi'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onDecline('Declined by user');
            }}
            className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
            aria-label="Decline"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Action Options */}
        <div className="p-6 space-y-3">
          {request.instructions && (
            <div className="p-3 bg-slate-50 border border-slate-200/70 rounded-xl text-xs text-slate-600">
              <span className="font-semibold text-slate-700">Note:</span> {request.instructions}
            </div>
          )}

          {cameraError && (
            <div className="p-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-xl text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>{cameraError}</span>
            </div>
          )}

          {/* LIVE CAMERA VIEWFINDER (For Photo & Video on Mac/Desktop/Mobile) */}
          {isCameraActive ? (
            <div className="space-y-3 animate-in fade-in zoom-in-95">
              <div className="relative rounded-2xl overflow-hidden bg-black aspect-video shadow-inner flex items-center justify-center">
                <video
                  ref={videoElementRef}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full object-cover transition-transform duration-200 ${
                    isMirrored ? '-scale-x-100' : 'scale-x-100'
                  }`}
                />
                {isRecordingVideo && (
                  <div className="absolute top-3 left-3 bg-rose-600/95 backdrop-blur-xs text-white px-2.5 py-1 rounded-full text-xs font-semibold flex items-center gap-1.5 shadow-md">
                    <span className="w-2 h-2 rounded-full bg-white animate-ping" />
                    <span>REC {formatSeconds(videoRecordSeconds)}</span>
                  </div>
                )}
                {/* Mirror Camera Toggle Button */}
                <button
                  type="button"
                  onClick={toggleMirror}
                  className="absolute top-3 right-3 py-1.5 px-3 rounded-full bg-slate-900/75 hover:bg-slate-900/90 backdrop-blur-md text-white text-xs font-medium flex items-center gap-1.5 border border-white/20 shadow-md transition-all active:scale-95 cursor-pointer z-10"
                  title={isMirrored ? 'Disable mirroring (show natural real-world view)' : 'Enable mirroring (selfie mode)'}
                >
                  <FlipHorizontal className="w-3.5 h-3.5" />
                  <span>{isMirrored ? 'Mirrored (Selfie)' : 'Natural (Real-world)'}</span>
                </button>
              </div>

              <p className="text-[11px] text-slate-400 text-center">
                Orientation: <strong className="text-slate-600">{isMirrored ? 'Mirrored (Selfie mode)' : 'Natural (Real-world)'}</strong>. Tap top-right button to flip.
              </p>

              {request.mode === 'photo' && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium transition-colors cursor-pointer"
                  >
                    Close Camera
                  </button>
                  <button
                    type="button"
                    onClick={capturePhoto}
                    className="flex-1 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-98 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-xs cursor-pointer transition-all"
                  >
                    <Camera className="w-4 h-4" />
                    <span>Capture Photo Now</span>
                  </button>
                </div>
              )}

              {request.mode === 'video' && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium transition-colors cursor-pointer"
                  >
                    Close Camera
                  </button>
                  {!isRecordingVideo ? (
                    <button
                      type="button"
                      onClick={startVideoRecording}
                      className="flex-1 py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 active:scale-98 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-xs cursor-pointer transition-all"
                    >
                      <Video className="w-4 h-4" />
                      <span>Start Recording Video</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={stopVideoRecording}
                      className="flex-1 py-3 px-4 rounded-xl bg-slate-900 hover:bg-black active:scale-98 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-xs cursor-pointer transition-all"
                    >
                      <Square className="w-4 h-4 fill-current text-rose-500" />
                      <span>Stop & Send Video</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : isRecordingAudio ? (
            /* AUDIO RECORDING ACTIVE STATE */
            <div className="p-5 rounded-2xl bg-rose-50 border border-rose-200 text-center space-y-3">
              <div className="flex items-center justify-center gap-2">
                <span className="w-3 h-3 rounded-full bg-rose-600 animate-ping" />
                <span className="text-xs font-bold text-rose-700 uppercase tracking-wider">Recording Voice Memo</span>
              </div>
              <p className="text-2xl font-mono font-bold text-rose-950">{formatSeconds(recordSeconds)}</p>
              <button
                type="button"
                onClick={stopVoiceRecording}
                className="w-full py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 active:scale-98 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-xs cursor-pointer"
              >
                <Square className="w-4 h-4 fill-current" />
                <span>Stop & Send Voice Memo</span>
              </button>
            </div>
          ) : (
            <>
              {/* PHOTO MODE */}
              {request.mode === 'photo' && (
                <>
                  <button
                    type="button"
                    onClick={() => startCamera(false)}
                    className="w-full py-3.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-98 text-white font-semibold text-sm flex items-center justify-center gap-2.5 transition-all cursor-pointer shadow-xs"
                  >
                    <Camera className="w-4 h-4" />
                    <span>Open Camera Viewfinder</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    className="w-full py-3 px-4 rounded-xl bg-slate-50 hover:bg-slate-100 active:scale-98 text-slate-700 border border-slate-200/80 font-medium text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
                  >
                    <ImageIcon className="w-4 h-4 text-emerald-600" />
                    <span>Choose Photo from Finder / Files</span>
                  </button>
                </>
              )}

              {/* VIDEO MODE */}
              {request.mode === 'video' && (
                <>
                  <button
                    type="button"
                    onClick={() => startCamera(true)}
                    className="w-full py-3.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 active:scale-98 text-white font-semibold text-sm flex items-center justify-center gap-2.5 transition-all cursor-pointer shadow-xs"
                  >
                    <Video className="w-4 h-4" />
                    <span>Open Camera Video Recorder</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => videoGalleryInputRef.current?.click()}
                    className="w-full py-3 px-4 rounded-xl bg-slate-50 hover:bg-slate-100 active:scale-98 text-slate-700 border border-slate-200/80 font-medium text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
                  >
                    <Play className="w-4 h-4 text-rose-600" />
                    <span>Choose Video from Finder / Files</span>
                  </button>
                </>
              )}

              {/* AUDIO MODE */}
              {request.mode === 'audio' && (
                <>
                  <button
                    type="button"
                    onClick={startVoiceRecording}
                    className="w-full py-3.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-98 text-white font-semibold text-sm flex items-center justify-center gap-2.5 transition-all cursor-pointer shadow-xs"
                  >
                    <Mic className="w-4 h-4" />
                    <span>Record Voice Note with Microphone</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => audioInputRef.current?.click()}
                    className="w-full py-3 px-4 rounded-xl bg-slate-50 hover:bg-slate-100 active:scale-98 text-slate-700 border border-slate-200/80 font-medium text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
                  >
                    <Mic className="w-4 h-4 text-indigo-600" />
                    <span>Choose Audio File from Finder</span>
                  </button>
                </>
              )}

              {/* DOCUMENT MODE */}
              {request.mode === 'document' && (
                <button
                  type="button"
                  onClick={() => documentInputRef.current?.click()}
                  className="w-full py-3.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-98 text-white font-semibold text-sm flex items-center justify-center gap-2.5 transition-all cursor-pointer shadow-xs"
                >
                  <FileText className="w-4 h-4" />
                  <span>Choose Document / File</span>
                </button>
              )}
            </>
          )}

          {/* Decline button */}
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onDecline('Declined by user');
            }}
            className="w-full py-2.5 text-xs text-slate-400 hover:text-slate-600 transition-colors cursor-pointer text-center"
          >
            Decline Request
          </button>
        </div>
      </div>
    </div>
  );
}
