"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";

type Props = {
  onCapture: (dataUrl: string) => void;
  facingMode?: "user" | "environment";
};

export default function CameraCapture({ onCapture, facingMode = "user" }: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [ready, setReady] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let mounted = true;

    async function startCamera() {
      setReady(false);
      setErrorMessage("");
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("Trình duyệt không hỗ trợ truy cập camera.");
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
        });
        if (!mounted) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) throw new Error("Không tìm thấy vùng hiển thị camera.");
        video.srcObject = stream;
        await video.play();
        if (mounted) setReady(true);
      } catch (cause) {
        const error = cause instanceof Error ? cause : new Error(String(cause));
        if (mounted) setErrorMessage(`Không thể mở camera: ${error.message}`);
      }
    }

    void startCamera();
    return () => {
      mounted = false;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, [facingMode]);

  const handleCapture = useCallback(() => {
    const video = videoRef.current;
    if (!video || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !video.videoWidth) {
      setErrorMessage("Camera chưa sẵn sàng. Vui lòng đợi một chút.");
      return;
    }

    const scale = Math.min(1, 1280 / video.videoWidth);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) {
      setErrorMessage("Không thể xử lý ảnh từ camera.");
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    onCapture(canvas.toDataURL("image/jpeg", 0.82));
    setErrorMessage("");
  }, [onCapture]);

  return (
    <div className="w-full">
      <video
        ref={videoRef}
        className="block h-auto w-full max-w-[640px] rounded-lg bg-black"
        style={{ aspectRatio: "4 / 3", objectFit: "cover" }}
        playsInline
        muted
        autoPlay
      />
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={handleCapture}
          disabled={!ready}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          Chụp ảnh
        </button>
        <span className="text-sm text-gray-500">{ready ? "Camera sẵn sàng" : "Đang kết nối camera..."}</span>
      </div>
      {errorMessage && <p className="mt-2 text-sm text-red-600" role="alert">{errorMessage}</p>}
    </div>
  );
}
