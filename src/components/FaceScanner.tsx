"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";

type BoundingBox = { x: number; y: number; w: number; h: number };
type Detected = { dataUrl: string; bbox?: BoundingBox };
type FaceApi = {
  nets: { tinyFaceDetector: { loadFromUri: (url: string) => Promise<void> } };
  TinyFaceDetectorOptions: new (options?: { inputSize?: number; scoreThreshold?: number }) => unknown;
  detectSingleFace: (input: HTMLVideoElement, options: unknown) => Promise<{ box: { x: number; y: number; width: number; height: number } } | undefined>;
};

declare global {
  interface Window {
    faceapi?: FaceApi;
    __faceApiScriptPromise?: Promise<FaceApi>;
    __tinyFaceModelPromise?: Promise<void>;
  }
}

interface FaceScannerProps {
  onDetected: (d: Detected) => void;
  onError?: (e: Error) => void;
  onCancel?: () => void;
}

const BACKEND_URL = (process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:4000").replace(/\/$/, "");
const MODEL_URL = "/face-api-models";
const MODEL_TIMEOUT_MS = 15000;
const SERVER_TIMEOUT_MS = 5000;
const SERVER_INTERVAL_MS = 900;

function loadFaceApi(): Promise<FaceApi> {
  if (typeof window === "undefined") return Promise.reject(new Error("Face API chỉ chạy trên trình duyệt."));
  if (window.faceapi) return Promise.resolve(window.faceapi);
  if (window.__faceApiScriptPromise) return window.__faceApiScriptPromise;

  window.__faceApiScriptPromise = new Promise<FaceApi>((resolve, reject) => {
    const script = document.createElement("script");
    const timeout = window.setTimeout(() => {
      script.remove();
      reject(new Error("Tải thư viện nhận diện khuôn mặt quá thời gian."));
    }, MODEL_TIMEOUT_MS);
    script.src = "https://cdn.jsdelivr.net/npm/face-api.js@0.22.2/dist/face-api.min.js";
    script.async = true;
    script.onload = () => {
      window.clearTimeout(timeout);
      if (window.faceapi) resolve(window.faceapi);
      else reject(new Error("Không khởi tạo được face-api.js."));
    };
    script.onerror = () => {
      window.clearTimeout(timeout);
      reject(new Error("Không tải được face-api.js từ CDN."));
    };
    document.head.appendChild(script);
  }).catch((error) => {
    window.__faceApiScriptPromise = undefined;
    throw error;
  });
  return window.__faceApiScriptPromise;
}

async function loadTinyModel(faceapi: FaceApi): Promise<void> {
  if (!window.__tinyFaceModelPromise) {
    window.__tinyFaceModelPromise = faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL).catch((error) => {
      window.__tinyFaceModelPromise = undefined;
      throw error;
    });
  }
  return window.__tinyFaceModelPromise;
}

export default function FaceScanner({ onDetected, onError, onCancel }: FaceScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const busyRef = useRef(false);
  const activeRef = useRef(false);
  const detectedRef = useRef(false);
  const callbackRef = useRef({ onDetected, onError, onCancel });
  const [message, setMessage] = useState("Đang khởi động camera...");
  const [cameraReady, setCameraReady] = useState(false);
  const [scanning, setScanning] = useState(false);

  useEffect(() => {
    callbackRef.current = { onDetected, onError, onCancel };
  }, [onDetected, onError, onCancel]);

  useEffect(() => {
    let mounted = true;
    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        const error = new Error("Trình duyệt không hỗ trợ truy cập camera.");
        setMessage(error.message);
        callbackRef.current.onError?.(error);
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        });
        if (!mounted) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) throw new Error("Không tìm thấy phần tử video.");
        video.srcObject = stream;
        await video.play();
        if (!mounted) return;
        setCameraReady(true);
        setMessage('Camera sẵn sàng. Nhấn "Bắt đầu quét".');
      } catch (cause) {
        const error = cause instanceof Error ? cause : new Error(String(cause));
        setMessage(`Không thể mở camera: ${error.message}`);
        callbackRef.current.onError?.(error);
      }
    }
    void startCamera();
    return () => {
      mounted = false;
      activeRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, []);

  const stopScanning = useCallback(() => {
    activeRef.current = false;
    setScanning(false);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    busyRef.current = false;
  }, []);

  useEffect(() => {
    if (!scanning || !cameraReady) return;
    activeRef.current = true;
    detectedRef.current = false;
    let faceapi: FaceApi | null = null;
    let useServerFallback = false;
    let lastServerAt = 0;

    const finish = (box: BoundingBox) => {
      const video = videoRef.current;
      if (!video || detectedRef.current || !activeRef.current) return;
      detectedRef.current = true;
      const sourceW = video.videoWidth || 640;
      const sourceH = video.videoHeight || 480;
      // Crop khuôn mặt có thêm lề để ảnh đăng ký không chứa quá nhiều nền.
      const padX = Math.round(box.w * 0.22);
      const padY = Math.round(box.h * 0.28);
      const sx = Math.max(0, box.x - padX);
      const sy = Math.max(0, box.y - padY);
      const sw = Math.min(sourceW - sx, box.w + padX * 2);
      const sh = Math.min(sourceH - sy, box.h + padY * 2);
      const canvas = document.createElement("canvas");
      canvas.width = 400;
      canvas.height = 400;
      const context = canvas.getContext("2d");
      if (!context || sw <= 0 || sh <= 0) {
        detectedRef.current = false;
        return;
      }
      context.drawImage(video, sx, sy, sw, sh, 0, 0, 400, 400);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.86);
      stopScanning();
      setMessage("Đã nhận diện khuôn mặt.");
      callbackRef.current.onDetected({ dataUrl, bbox: box });
    };

    const tick = async () => {
      if (!activeRef.current) return;
      const video = videoRef.current;
      if (!video || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !video.videoWidth) {
        timerRef.current = setTimeout(() => void tick(), 120);
        return;
      }
      if (busyRef.current) {
        timerRef.current = setTimeout(() => void tick(), 60);
        return;
      }
      busyRef.current = true;
      try {
        let box: BoundingBox | undefined;
        if (faceapi) {
          const result = await faceapi.detectSingleFace(
            video,
            new faceapi.TinyFaceDetectorOptions({ inputSize: 160, scoreThreshold: 0.42 })
          );
          if (result?.box) {
            const b = result.box;
            box = { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };
          }
        } else if (useServerFallback && Date.now() - lastServerAt >= SERVER_INTERVAL_MS) {
          lastServerAt = Date.now();
          const scale = Math.min(1, 320 / video.videoWidth, 240 / video.videoHeight);
          const width = Math.max(1, Math.round(video.videoWidth * scale));
          const height = Math.max(1, Math.round(video.videoHeight * scale));
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const context = canvas.getContext("2d");
          if (context) {
            context.drawImage(video, 0, 0, width, height);
            const controller = new AbortController();
            const timeout = window.setTimeout(() => controller.abort(), SERVER_TIMEOUT_MS);
            try {
              const response = await fetch(`${BACKEND_URL}/api/detect-face`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ dataUrl: canvas.toDataURL("image/jpeg", 0.6) }),
                signal: controller.signal,
              });
              if (response.ok) {
                const result = await response.json();
                if (result?.success && result?.bbox) {
                  box = {
                    x: Math.round(result.bbox.x * video.videoWidth / width),
                    y: Math.round(result.bbox.y * video.videoHeight / height),
                    w: Math.round(result.bbox.w * video.videoWidth / width),
                    h: Math.round(result.bbox.h * video.videoHeight / height),
                  };
                }
              }
            } catch (error) {
              if (!(error instanceof DOMException && error.name === "AbortError")) console.warn("Backend face detection:", error);
            } finally {
              window.clearTimeout(timeout);
            }
          }
        }
        if (box) {
          const ratio = (box.w * box.h) / (video.videoWidth * video.videoHeight);
          if (ratio >= 0.012) {
            finish(box);
            return;
          }
        }
      } catch (cause) {
        console.warn("Local face detection failed; switching to backend fallback.", cause);
        faceapi = null;
        useServerFallback = true;
        setMessage("Đang chuyển sang nhận diện qua máy chủ...");
      } finally {
        busyRef.current = false;
      }
      if (activeRef.current && !detectedRef.current) {
        timerRef.current = setTimeout(() => void tick(), faceapi ? 180 : 120);
      }
    };

    setMessage("Đang tải bộ nhận diện khuôn mặt lần đầu...");
    void (async () => {
      try {
        faceapi = await loadFaceApi();
        await loadTinyModel(faceapi);
        if (!activeRef.current) return;
        setMessage("Đã tải mô hình. Đang nhận diện trực tiếp trên trình duyệt...");
      } catch (error) {
        console.warn("Không tải được mô hình nhận diện cục bộ:", error);
        useServerFallback = true;
        setMessage("Không tải được mô hình cục bộ; đang nhận diện qua máy chủ...");
      }
      if (activeRef.current) timerRef.current = setTimeout(() => void tick(), 80);
    })();

    return () => {
      activeRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = null;
      busyRef.current = false;
    };
  }, [scanning, cameraReady, stopScanning]);

  const handleCancel = useCallback(() => {
    stopScanning();
    callbackRef.current.onCancel?.();
  }, [stopScanning]);

  return (
    <div className="w-full space-y-3">
      <div className="relative mx-auto w-full max-w-[640px] overflow-hidden rounded-xl bg-black">
        <video ref={videoRef} className="block h-auto w-full" style={{ aspectRatio: "4 / 3", objectFit: "cover" }} playsInline muted autoPlay />
        {scanning && <div className="pointer-events-none absolute inset-0 border-2 border-emerald-400/70"><div className="absolute left-0 right-0 top-1/2 border-t border-emerald-300/80" /></div>}
      </div>
      <p className="text-sm text-gray-600" aria-live="polite">{message}</p>
      <div className="flex flex-wrap gap-2">
        {!scanning ? (
          <button type="button" disabled={!cameraReady} onClick={() => setScanning(true)} className="rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white disabled:cursor-not-allowed disabled:opacity-50">Bắt đầu quét</button>
        ) : (
          <button type="button" onClick={stopScanning} className="rounded-lg bg-orange-600 px-4 py-2 font-medium text-white">Dừng quét</button>
        )}
        <button type="button" onClick={handleCancel} className="rounded-lg border px-4 py-2 font-medium">Hủy</button>
      </div>
    </div>
  );
}
