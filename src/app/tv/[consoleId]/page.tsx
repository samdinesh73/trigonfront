"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { apiRequest, getApiBase } from "@/lib/api";
import { formatCountdown } from "@/lib/format";
import { playWarningChime } from "@/lib/audio";

interface TvStatusResponse {
  serverTime: string;
  warningMinutes: number;
  console: {
    id: string;
    name: string;
    type: "PS5" | "PS4";
    status: "AVAILABLE" | "OCCUPIED" | "MAINTENANCE";
    hourlyRate: number;
  };
  activeSession: {
    id: number;
    sessionCode: string;
    playerName: string;
    customerCode: string;
    checkInTime: string;
    endTime: string;
    durationMins: number;
    remainingMs: number;
    warned5Min: boolean;
    alarmAcknowledged: boolean;
  } | null;
}

type Corner = "top-right" | "top-left" | "bottom-right" | "bottom-left";

export default function TvCornerHudPage() {
  const params = useParams<{ consoleId: string }>();
  const consoleId = String(params?.consoleId ?? "PS5-01").toUpperCase();

  const [data, setData] = useState<TvStatusResponse | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [corner, setCorner] = useState<Corner>("top-right");
  const lastWarnedIdRef = useRef<number | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const res = await apiRequest<TvStatusResponse>(
        `/public/tv/${encodeURIComponent(consoleId)}`
      );
      setClockOffsetMs(new Date(res.serverTime).getTime() - Date.now());
      setData(res);
    } catch {
      // ignore transient poll error
    }
  }, [consoleId]);

  useEffect(() => {
    void loadStatus();
    const es = new EventSource(`${getApiBase()}/public/events`);
    const refresh = () => void loadStatus();
    es.addEventListener("session_started", refresh);
    es.addEventListener("session_updated", refresh);
    es.addEventListener("session_ended", refresh);
    es.addEventListener("session_expired", refresh);
    es.addEventListener("console_updated", refresh);

    const poll = setInterval(refresh, 5000);
    return () => {
      es.close();
      clearInterval(poll);
    };
  }, [loadStatus]);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const session = data?.activeSession ?? null;
  const warningMins = data?.warningMinutes ?? 5;
  const remainingMs = session
    ? Math.max(
        0,
        new Date(session.endTime).getTime() - (nowMs + clockOffsetMs)
      )
    : 0;
  const isWarning =
    Boolean(session) &&
    remainingMs > 0 &&
    remainingMs <= warningMins * 60 * 1000;

  useEffect(() => {
    if (session && isWarning && lastWarnedIdRef.current !== session.id) {
      lastWarnedIdRef.current = session.id;
      playWarningChime(false);
    }
  }, [session, isWarning]);

  const cornerClass =
    corner === "top-left"
      ? "top-5 left-5"
      : corner === "bottom-right"
      ? "bottom-5 right-5"
      : corner === "bottom-left"
      ? "bottom-5 left-5"
      : "top-5 right-5";

  return (
    <div className="min-h-screen bg-black relative select-none">
      {/* Subtle Corner Controls (bottom-center, unobtrusive) */}
      <div className="fixed bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 opacity-25 hover:opacity-100 transition-opacity bg-[#111113] border border-zinc-800 rounded px-2 py-1 text-[10px] font-mono text-zinc-400">
        {(
          ["top-right", "top-left", "bottom-right", "bottom-left"] as Corner[]
        ).map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCorner(c)}
            className={`px-2 py-0.5 rounded uppercase ${
              corner === c ? "bg-red-600 text-white" : "hover:text-zinc-200"
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      {/* Floating Corner Timer HUD */}
      <div
        className={`fixed ${cornerClass} min-w-[165px] rounded-md px-4 py-3 border transition-colors ${
          isWarning
            ? "bg-[#2a0707]/95 border-red-500"
            : "bg-[#09090b]/95 border-zinc-800"
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <span className="font-mono text-xs font-bold text-red-500">
            {consoleId}
          </span>
          {isWarning && (
            <span className="font-mono text-[10px] font-bold text-red-300">
              {warningMins}M LEFT
            </span>
          )}
        </div>

        {session && remainingMs > 0 ? (
          <>
            <div
              className={`text-3xl font-bold font-mono tabular-nums mt-0.5 ${
                isWarning ? "text-red-400" : "text-zinc-100"
              }`}
            >
              {formatCountdown(remainingMs)}
            </div>
            <p className="text-xs text-zinc-400 truncate max-w-[170px] mt-0.5">
              {session.playerName}
            </p>
          </>
        ) : (
          <>
            <div className="text-xl font-bold font-mono text-zinc-500 mt-1">
              READY
            </div>
            <p className="text-[11px] text-zinc-600 mt-0.5">
              Waiting for session
            </p>
          </>
        )}
      </div>
    </div>
  );
}
