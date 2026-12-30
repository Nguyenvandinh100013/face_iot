"use client";

import React, { useCallback, useState } from "react";
import CameraCapture from "@/components/CameraCapture";
import FaceScanner from "@/components/FaceScanner";

type Employee = {
  workerId: string;
  name?: string;
  department?: string;
  imageUrl?: string;
  descriptor?: number[];
};

type Detected = { dataUrl: string };

const BACKEND_URL = (process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:4000").replace(/\/$/, "");
const REGISTER_TIMEOUT_MS = 90000;
const MARK_TIMEOUT_MS = 30000;

export default function RegisterPage() {
  const [name, setName] = useState("");
  const [department, setDepartment] = useState("");
  const [createdEmployee, setCreatedEmployee] = useState<Employee | null>(null);
  const [capturedDataUrl, setCapturedDataUrl] = useState<string | null>(null);
  const [samples, setSamples] = useState<string[]>([]);
  const [msg, setMsg] = useState("");
  const [scanning, setScanning] = useState(false);
  const [scanningForMark, setScanningForMark] = useState(false);
  const [matchedEmployee, setMatchedEmployee] = useState<Employee | null>(null);
  const [saving, setSaving] = useState(false);
  const [marking, setMarking] = useState(false);

  const handleCapture = useCallback((dataUrl: string) => {
    setCapturedDataUrl(dataUrl);
    setSamples((previous) => [...previous, dataUrl]);
    setMsg("Đã thêm ảnh mẫu. Bạn có thể chụp thêm hoặc bấm Lưu.");
  }, []);

  const handleAutoDetected = useCallback((detected: Detected) => {
    setCapturedDataUrl(detected.dataUrl);
    setSamples((previous) => [...previous, detected.dataUrl]);
    setScanning(false);
    setMsg("Đã quét khuôn mặt và thêm vào samples. Bạn có thể chụp thêm hoặc bấm Lưu.");
  }, []);

  const handleAutoMarkDetected = useCallback(async (detected: Detected) => {
    setScanningForMark(false);
    setMarking(true);
    setMsg("Đã quét, đang gửi ảnh lên server để điểm danh...");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), MARK_TIMEOUT_MS);
    try {
      const body: Record<string, unknown> = { dataUrl: detected.dataUrl };
      if (createdEmployee?.workerId) body.id = createdEmployee.workerId;
      const response = await fetch(`${BACKEND_URL}/api/scan-and-mark`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const result = await response.json();
      if (!response.ok || !result?.success) {
        throw new Error(result?.error || `Server trả về HTTP ${response.status}`);
      }
      const attendance = result.attendance || result.data || result.result || null;
      if (attendance?.workerId) {
        setMsg(`Đã điểm danh: ${attendance.workerId}${attendance.txHash ? ` (tx: ${attendance.txHash})` : " (local)"}`);
        setMatchedEmployee(result.employee || null);
      } else {
        setMsg("Không tìm thấy nhân viên phù hợp trong hệ thống.");
        setMatchedEmployee(null);
      }
    } catch (cause) {
      const error = cause instanceof Error ? cause : new Error(String(cause));
      setMsg(error.name === "AbortError" ? "Quá thời gian chờ server điểm danh. Hãy kiểm tra backend và thử lại." : `Lỗi điểm danh: ${error.message}`);
      console.error("scan-and-mark failed", error);
    } finally {
      clearTimeout(timeout);
      setMarking(false);
    }
  }, [createdEmployee]);

  const handleScannerError = useCallback((error: Error) => {
    setMsg(`Lỗi quét: ${error.message}`);
  }, []);

  const handleCancelScan = useCallback(() => {
    setScanning(false);
    setScanningForMark(false);
    setMsg("Đã hủy quét.");
  }, []);

  const handleStartScan = useCallback(() => {
    setScanningForMark(false);
    setMsg("Đang chuẩn bị camera để quét tự động...");
    setScanning(true);
  }, []);

  const handleStartMark = useCallback(() => {
    setScanning(false);
    setMsg("Đang chuẩn bị camera để quét điểm danh...");
    setScanningForMark(true);
  }, []);

  const removeSample = useCallback((index: number) => {
    const removed = samples[index];
    const next = samples.filter((_, itemIndex) => itemIndex !== index);
    setSamples(next);
    if (capturedDataUrl === removed) setCapturedDataUrl(next[next.length - 1] || null);
  }, [capturedDataUrl, samples]);

  const resetForm = useCallback(() => {
    setCapturedDataUrl(null);
    setSamples([]);
    setName("");
    setDepartment("");
    setMsg("");
    setMatchedEmployee(null);
  }, []);

  const handleSave = useCallback(async () => {
    if (saving) return;
    if (samples.length === 0) {
      setMsg("Chưa có ảnh mẫu nào. Vui lòng chụp ít nhất 1 ảnh.");
      return;
    }

    setSaving(true);
    setMsg(`Đang gửi ${samples.length} ảnh mẫu lên server...`);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REGISTER_TIMEOUT_MS);
    try {
      const payload = {
        name: name.trim() || undefined,
        department: department.trim() || undefined,
        dataUrls: samples,
      };
      const response = await fetch(`${BACKEND_URL}/api/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const result = await response.json();
      if (!response.ok || !result?.success) {
        throw new Error(result?.error || `Server trả về HTTP ${response.status}`);
      }

      setMsg("Đăng ký nhân viên thành công.");
      setName("");
      setDepartment("");
      setCapturedDataUrl(null);
      setSamples([]);
      if (result.employee) setCreatedEmployee(result.employee);
    } catch (cause) {
      const error = cause instanceof Error ? cause : new Error(String(cause));
      setMsg(error.name === "AbortError" ? "Server xử lý quá lâu và đã hết thời gian chờ. Hãy kiểm tra backend/MongoDB." : `Lỗi khi lưu: ${error.message}`);
      console.error("register failed", error);
    } finally {
      clearTimeout(timeout);
      setSaving(false);
    }
  }, [department, name, samples, saving]);

  const scannerActive = scanning || scanningForMark;

  return (
    <div className="mx-auto max-w-4xl p-6">
      <div className="rounded-lg bg-white p-6 shadow">
        <h2 className="mb-4 text-2xl font-semibold">Đăng ký nhân viên</h2>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          <div className="md:col-span-2">
            <div className="space-y-4">
              <div>
                <label htmlFor="employee-name" className="block text-sm font-medium text-gray-700">Tên</label>
                <input id="employee-name" className="mt-1 block w-full rounded border border-gray-200 px-3 py-2" value={name} onChange={(event) => setName(event.target.value)} />
              </div>
              <div>
                <label htmlFor="employee-department" className="block text-sm font-medium text-gray-700">Bộ phận (tùy chọn)</label>
                <input id="employee-department" className="mt-1 block w-full rounded border border-gray-200 px-3 py-2" value={department} onChange={(event) => setDepartment(event.target.value)} />
              </div>

              <div className="rounded border border-dashed p-4">
                {scannerActive ? (
                  <FaceScanner
                    onDetected={scanningForMark ? handleAutoMarkDetected : handleAutoDetected}
                    onCancel={handleCancelScan}
                    onError={handleScannerError}
                  />
                ) : (
                  <>
                    <CameraCapture onCapture={handleCapture} />
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <button type="button" className="rounded bg-indigo-600 px-4 py-2 text-white" onClick={handleStartScan}>Quét tự động</button>
                      <button type="button" className="rounded border px-4 py-2" onClick={handleStartMark}>Quét &amp; Điểm danh</button>
                      <span className="text-sm text-gray-500">Hoặc nhấn chụp để lấy ảnh thủ công.</span>
                    </div>
                  </>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button type="button" className="rounded bg-green-600 px-4 py-2 text-white disabled:cursor-not-allowed disabled:opacity-50" onClick={handleSave} disabled={saving || scannerActive}>
                  {saving ? "Đang lưu..." : "Lưu đăng ký"}
                </button>
                <button type="button" className="rounded border px-3 py-2 disabled:opacity-50" onClick={resetForm} disabled={saving || marking}>Reset</button>
              </div>
            </div>
          </div>

          <div>
            <div className="rounded border p-4">
              <h3 className="mb-2 font-medium">Ảnh preview</h3>
              {capturedDataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={capturedDataUrl} alt="Ảnh preview" className="mb-3 w-full rounded" />
              ) : (
                <div className="flex h-40 w-full items-center justify-center bg-gray-50 text-gray-400">Chưa có ảnh</div>
              )}

              <div className="mt-3">
                <h4 className="mb-2 text-sm font-medium">Samples ({samples.length})</h4>
                <div className="flex flex-wrap gap-2">
                  {samples.length === 0 && <div className="text-sm text-gray-500">Chưa có sample nào</div>}
                  {samples.map((sample, index) => (
                    <div key={`${index}-${sample.slice(-20)}`} className="relative">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={sample} alt={`Sample ${index + 1}`} className="h-20 w-20 rounded border object-cover" />
                      <button type="button" aria-label={`Xóa sample ${index + 1}`} className="absolute -right-2 -top-2 h-6 w-6 rounded-full bg-red-600 text-xs text-white" onClick={() => removeSample(index)}>×</button>
                    </div>
                  ))}
                </div>
              </div>

              {matchedEmployee && (
                <div className="mt-4 rounded border border-green-100 bg-green-50 p-3">
                  <div className="text-sm font-medium">Đã khớp: {matchedEmployee.name || matchedEmployee.workerId}</div>
                  <div className="text-xs text-gray-600">WorkerId: {matchedEmployee.workerId}</div>
                </div>
              )}
              {createdEmployee && (
                <div className="mt-4 rounded border border-blue-100 bg-blue-50 p-3">
                  <div className="text-sm font-medium">Employee đã tạo: {createdEmployee.name || createdEmployee.workerId}</div>
                  <div className="text-xs text-gray-600">WorkerId: {createdEmployee.workerId}</div>
                </div>
              )}
            </div>
            <div className="mt-4 text-sm text-red-600" aria-live="polite">{marking ? "Đang xử lý điểm danh... " : ""}{msg}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
