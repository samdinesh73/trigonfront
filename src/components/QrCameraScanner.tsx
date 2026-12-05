"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { Html5Qrcode, Html5QrcodeScannerState } from "html5-qrcode";
import { X, Camera } from "lucide-react";

interface QrCameraScannerProps {
  onScanSuccess: (decodedText: string) => void;
  onClose: () => void;
}

async function safelyStopScanner(scanner: Html5Qrcode | null): Promise<void> {
  if (!scanner) return;
  try {
    const state = scanner.getState();
    if (
      state === Html5QrcodeScannerState.SCANNING ||
      state === Html5QrcodeScannerState.PAUSED
    ) {
      await scanner.stop();
    }
  } catch {
    // Ignore stop errors if scanner wasn't active yet
  }
  try {
    scanner.clear();
  } catch {
    // Ignore clear errors if DOM was already unmounted
  }
}

export function QrCameraScanner({
  onScanSuccess,
  onClose,
}: QrCameraScannerProps) {
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(true);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const onScanRef = useRef(onScanSuccess);
  const hasScannedRef = useRef(false);
  const rawId = useId();
  const readerId = `trigon-qr-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  useEffect(() => {
    onScanRef.current = onScanSuccess;
  }, [onScanSuccess]);

  useEffect(() => {
    let cancelled = false;
    let scanner: Html5Qrcode | null = null;

    const startScanner = async () => {
      try {
        if (
          typeof window === "undefined" ||
          typeof navigator === "undefined" ||
          !navigator.mediaDevices ||
          typeof navigator.mediaDevices.getUserMedia !== "function"
        ) {
          if (!cancelled) {
            setErrorMsg(
              "Camera access requires localhost or HTTPS. Use Manual Player ID or Quick-Scan below."
            );
            setIsStarting(false);
          }
          return;
        }

        const hostEl = hostRef.current;
        if (!hostEl || cancelled) return;

        hostEl.innerHTML = "";
        const targetEl = document.createElement("div");
        targetEl.id = readerId;
        hostEl.appendChild(targetEl);

        scanner = new Html5Qrcode(readerId, { verbose: false });

        const config = { fps: 10, qrbox: { width: 220, height: 220 } };
        const onSuccess = (decodedText: string) => {
          if (!hasScannedRef.current && !cancelled) {
            hasScannedRef.current = true;
            onScanRef.current(decodedText);
          }
        };
        const onFailure = () => { };

        try {
          await scanner.start(
            { facingMode: "environment" },
            config,
            onSuccess,
            onFailure
          );
        } catch {
          if (cancelled) return;
          const cameras = await Html5Qrcode.getCameras();
          if (!cameras || cameras.length === 0) {
            throw new Error("No camera device detected");
          }
          await scanner.start(cameras[0].id, config, onSuccess, onFailure);
        }

        if (cancelled) {
          await safelyStopScanner(scanner);
          return;
        }

        setIsStarting(false);
      } catch (err) {
        await safelyStopScanner(scanner);
        if (!cancelled) {
          const detail =
            err instanceof Error && err.message ? ` (${err.message})` : "";
          setErrorMsg(
            `Camera unavailable or permission denied${detail}. Use Manual Player ID or Quick-Scan below.`
          );
          setIsStarting(false);
        }
      }
    };

    void startScanner();

    return () => {
      cancelled = true;
      const toStop = scanner;
      scanner = null;
      void safelyStopScanner(toStop);
      if (hostRef.current) {
        hostRef.current.innerHTML = "";
      }
    };
  }, [readerId]);

  return (
    <div className="mb-4 bg-black rounded-md border border-red-800/70 p-3">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-medium text-red-400 flex items-center gap-1.5">
          <Camera className="w-3.5 h-3.5" />
          {isStarting ? "Initializing camera..." : "Align Customer QR Pass"}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="text-xs text-zinc-400 hover:text-zinc-100 flex items-center gap-1"
        >
          <X className="w-3.5 h-3.5" /> Close
        </button>
      </div>
      <div
        ref={hostRef}
        className="w-full rounded overflow-hidden bg-zinc-950 min-h-[220px]"
      />
      {errorMsg && <p className="text-xs text-red-400 mt-2">{errorMsg}</p>}
    </div>
  );
}
