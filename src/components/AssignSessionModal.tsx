"use client";

import React, { useState } from "react";
import { Check, X, Clock } from "lucide-react";
import type { ConsoleRecord, CustomerProfile } from "@/lib/api";
import { formatTime } from "@/lib/format";

interface AssignSessionModalProps {
  customer: CustomerProfile;
  markedCheckInTime: string;
  consoles: ConsoleRecord[];
  onClose: () => void;
  onConfirm: (consoleId: string, durationMins: number) => Promise<void>;
}

const PRESETS = [
  { label: "30 Mins", mins: 30 },
  { label: "1 Hour", mins: 60 },
  { label: "2 Hours", mins: 120 },
  { label: "3 Hours", mins: 180 },
];

export function AssignSessionModal({
  customer,
  markedCheckInTime,
  consoles,
  onClose,
  onConfirm,
}: AssignSessionModalProps) {
  const availableConsoles = consoles.filter((c) => c.status === "AVAILABLE");
  const [selectedConsoleId, setSelectedConsoleId] = useState<string>(
    availableConsoles[0]?.id ?? ""
  );
  const [durationMins, setDurationMins] = useState<number>(60);
  const [submitting, setSubmitting] = useState(false);

  const selectedConsole = consoles.find((c) => c.id === selectedConsoleId);
  const calculatedPrice = selectedConsole
    ? Math.round((durationMins / 60) * selectedConsole.hourlyRate)
    : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedConsoleId || durationMins <= 0) return;
    setSubmitting(true);
    try {
      await onConfirm(selectedConsoleId, durationMins);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-[#111113] border border-zinc-800 rounded-md max-w-md w-full p-6 shadow-2xl">
        <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded bg-red-600/15 border border-red-700/60 text-red-500 flex items-center justify-center">
              <Check className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-semibold text-sm text-zinc-100">
                QR Verified &amp; Marked
              </h3>
              <p className="text-[11px] text-zinc-400">
                Select station &amp; playtime duration
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-500 hover:text-zinc-200 p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="bg-[#09090b] border border-zinc-800 rounded-md p-3.5 flex items-center justify-between">
            <div>
              <p className="text-[10px] uppercase tracking-wider text-zinc-500">
                Player
              </p>
              <p className="font-semibold text-zinc-100 text-sm">
                {customer.name}
              </p>
              <p className="text-xs font-mono text-zinc-400">
                {customer.customerCode} &middot; {customer.phone}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[10px] uppercase tracking-wider text-zinc-500">
                Check-In Time
              </p>
              <p className="font-semibold text-red-400 font-mono text-sm tabular-nums">
                {formatTime(markedCheckInTime)}
              </p>
              <p className="text-[11px] text-zinc-500">
                {new Date(markedCheckInTime).toLocaleDateString()}
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-2">
              1. Select Station
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {consoles.map((c) => {
                const isAvail = c.status === "AVAILABLE";
                const isSelected = c.id === selectedConsoleId;

                if (!isAvail) {
                  return (
                    <div
                      key={c.id}
                      className="p-2.5 rounded-md border border-zinc-800/70 bg-black/40 opacity-40 cursor-not-allowed text-left"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-xs text-zinc-400">
                          {c.id}
                        </span>
                        <span className="text-[10px] uppercase text-zinc-500">
                          {c.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-600 mt-1">
                        Unavailable
                      </p>
                    </div>
                  );
                }

                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedConsoleId(c.id)}
                    className={`p-2.5 rounded-md border text-left transition-colors ${isSelected
                        ? "border-red-600 bg-red-600/10"
                        : "border-zinc-800 bg-[#09090b] hover:border-zinc-700"
                      }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-zinc-100">
                        {c.id}
                      </span>
                      <span
                        className={`text-[10px] font-mono ${c.type === "PS5" ? "text-red-400" : "text-zinc-400"
                          }`}
                      >
                        {c.type}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400 font-mono mt-1">
                      ₹{c.hourlyRate}/hr
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-2">
              2. Playtime Duration
            </label>
            <div className="grid grid-cols-3 gap-2 mb-2.5">
              {PRESETS.map((p) => (
                <button
                  key={p.mins}
                  type="button"
                  onClick={() => setDurationMins(p.mins)}
                  className={`py-2 px-2 rounded-md border text-xs font-medium transition-colors ${durationMins === p.mins
                      ? "border-red-600 bg-red-600/15 text-red-300 font-semibold"
                      : "border-zinc-800 bg-[#09090b] text-zinc-300 hover:border-zinc-700"
                    }`}
                >
                  {p.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setDurationMins(5.25)}
                className={`col-span-2 py-2 px-2 rounded-md border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${durationMins === 5.25
                    ? "border-red-600 bg-red-600/15 text-red-300 font-semibold"
                    : "border-zinc-800 bg-[#09090b] text-zinc-400 hover:border-red-800 hover:text-zinc-200"
                  }`}
              >
                <Clock className="w-3.5 h-3.5 text-red-500" />
                Test 5m 15s (Alarm)
              </button>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-400">Custom Minutes:</span>
              <input
                type="number"
                step="0.25"
                min="1"
                max="720"
                value={durationMins}
                onChange={(e) => setDurationMins(Number(e.target.value) || 0)}
                className="w-24 bg-[#09090b] border border-zinc-800 rounded-md px-2.5 py-1.5 text-sm font-mono text-zinc-100 focus:outline-none focus:border-red-600"
              />
              <span className="text-xs text-zinc-500">mins</span>
            </div>
          </div>

          <div className="bg-[#09090b] border border-zinc-800 rounded-md p-3 flex items-center justify-between">
            <span className="text-xs text-zinc-400">Session Total</span>
            <span className="text-base font-bold text-zinc-100 font-mono tabular-nums">
              ₹{calculatedPrice}
            </span>
          </div>

          <div className="flex items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 font-medium text-xs transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !selectedConsoleId}
              className="flex-1 py-2.5 rounded-md bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-semibold text-xs transition-colors"
            >
              {submitting ? "Starting..." : "Start Session"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
