"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  UserRound,
  LogOut,
  Clock,
  Hourglass,
  MonitorOff,
  Bell,
  Check,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import {
  apiRequest,
  getApiBase,
  type CustomerProfile,
  type NotificationRecord,
  type SessionRecord,
} from "@/lib/api";
import {
  formatCountdown,
  formatDurationLabel,
  formatShortTime,
} from "@/lib/format";
import {
  playWarningChime,
  requestDesktopNotificationPermission,
  triggerDesktopNotification,
} from "@/lib/audio";

const CUSTOMER_TOKEN_KEY = "nexusplay_customer_token";

interface DashboardResponse {
  serverTime: string;
  customer: CustomerProfile;
  activeSession: SessionRecord | null;
  sessions: SessionRecord[];
  notifications: NotificationRecord[];
}

export default function CustomerPortalPage() {
  const [token, setToken] = useState<string | null>(null);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [demoPlayers, setDemoPlayers] = useState<
    Array<{ id: number; customerCode: string; name: string; phone: string }>
  >([]);

  const [identifier, setIdentifier] = useState("");
  const [regName, setRegName] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [isMuted, setIsMuted] = useState(false);
  const [silencedSessionIds, setSilencedSessionIds] = useState<Set<number>>(
    () => new Set()
  );
  const [toast, setToast] = useState<{ title: string; body: string } | null>(
    null
  );
  const lastWarnedSessionIdRef = useRef<number | null>(null);

  const showToast = useCallback((title: string, body: string) => {
    setToast({ title, body });
    setTimeout(() => {
      setToast((prev) => (prev?.title === title ? null : prev));
    }, 5000);
  }, []);

  const loadDashboard = useCallback(async (authToken: string) => {
    try {
      const data = await apiRequest<DashboardResponse>(
        "/customers/my-dashboard",
        {},
        authToken
      );
      const serverMs = new Date(data.serverTime).getTime();
      setClockOffsetMs(serverMs - Date.now());
      setDashboard(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg.includes("Authentication") || msg.includes("Invalid")) {
        localStorage.removeItem(CUSTOMER_TOKEN_KEY);
        setToken(null);
        setDashboard(null);
      }
    }
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem(CUSTOMER_TOKEN_KEY);
    if (saved) {
      setToken(saved);
      void loadDashboard(saved);
    }

    apiRequest<{
      customers: Array<{
        id: number;
        customerCode: string;
        name: string;
        phone: string;
      }>;
    }>("/auth/customer/demo-list")
      .then((res) => setDemoPlayers(res.customers))
      .catch(() => { });
  }, [loadDashboard]);

  useEffect(() => {
    if (!token) return;

    const es = new EventSource(
      `${getApiBase()}/events?token=${encodeURIComponent(token)}`
    );

    const refresh = () => {
      void loadDashboard(token);
    };

    es.addEventListener("session_started", () => {
      showToast("Session Started", "Your console session is active.");
      refresh();
    });

    es.addEventListener("session_updated", () => {
      showToast("Session Extended", "Your console time has been updated.");
      refresh();
    });

    es.addEventListener("session_ended", refresh);
    es.addEventListener("session_expired", () => {
      playWarningChime(isMuted);
      showToast("Session Ended", "Your gaming session has finished.");
      refresh();
    });

    es.addEventListener("five_minute_warning", (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as {
          title: string;
          message: string;
        };
        playWarningChime(isMuted);
        triggerDesktopNotification(data.title, data.message);
        showToast(data.title, data.message);
      } catch {
        playWarningChime(isMuted);
      }
      refresh();
    });

    es.addEventListener("alarm_acknowledged", refresh);

    const poll = setInterval(refresh, 10000);
    return () => {
      es.close();
      clearInterval(poll);
    };
  }, [token, isMuted, loadDashboard, showToast]);

  useEffect(() => {
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const activeSession = dashboard?.activeSession ?? null;
  const adjustedNowMs = nowMs + clockOffsetMs;
  const remainingMs = activeSession
    ? Math.max(0, new Date(activeSession.endTime).getTime() - adjustedNowMs)
    : 0;
  const isFiveMinWarning =
    Boolean(activeSession) &&
    remainingMs > 0 &&
    remainingMs <= 5 * 60 * 1000 &&
    !activeSession!.alarmAcknowledged &&
    !silencedSessionIds.has(activeSession!.id);

  useEffect(() => {
    if (
      activeSession &&
      remainingMs > 0 &&
      remainingMs <= 5 * 60 * 1000 &&
      lastWarnedSessionIdRef.current !== activeSession.id
    ) {
      lastWarnedSessionIdRef.current = activeSession.id;
      playWarningChime(isMuted);
    }
  }, [activeSession, remainingMs, isMuted]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      void requestDesktopNotificationPermission();

      if (authMode === "login") {
        const res = await apiRequest<{
          token: string;
          customer: CustomerProfile;
        }>("/auth/customer/login", {
          method: "POST",
          body: JSON.stringify({ identifier, password }),
        });
        localStorage.setItem(CUSTOMER_TOKEN_KEY, res.token);
        setToken(res.token);
        await loadDashboard(res.token);
      } else {
        const res = await apiRequest<{
          token: string;
          customer: CustomerProfile;
        }>("/auth/customer/register", {
          method: "POST",
          body: JSON.stringify({ name: regName, phone: regPhone, password }),
        });
        localStorage.setItem(CUSTOMER_TOKEN_KEY, res.token);
        setToken(res.token);
        await loadDashboard(res.token);
      }
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : "Authentication failed"
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleQuickDemoLogin = async (phone: string) => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      void requestDesktopNotificationPermission();
      const res = await apiRequest<{
        token: string;
        customer: CustomerProfile;
      }>("/auth/customer/login", {
        method: "POST",
        body: JSON.stringify({ identifier: phone, password: "player123" }),
      });
      localStorage.setItem(CUSTOMER_TOKEN_KEY, res.token);
      setToken(res.token);
      await loadDashboard(res.token);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Quick login failed");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem(CUSTOMER_TOKEN_KEY);
    setToken(null);
    setDashboard(null);
  };

  const handleAcknowledgeAlarm = async () => {
    if (!activeSession || !token) return;
    setSilencedSessionIds((prev) => new Set(prev).add(activeSession.id));
    try {
      await apiRequest(
        `/sessions/${activeSession.id}/acknowledge`,
        { method: "POST" },
        token
      );
      await loadDashboard(token);
    } catch {
      // already silenced locally
    }
  };

  const customer = dashboard?.customer;
  const qrPayload = customer
    ? JSON.stringify({
      app: "Trigon Gaming",
      customerCode: customer.customerCode,
      qrToken: customer.qrToken,
    })
    : "";

  const progressPct = activeSession
    ? Math.max(
      0,
      Math.min(
        100,
        (remainingMs / (activeSession.durationMins * 60 * 1000)) * 100
      )
    )
    : 0;

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar
        isMuted={isMuted}
        onToggleMute={() => {
          const next = !isMuted;
          setIsMuted(next);
          if (!next) playWarningChime(false);
        }}
        onTestAlarm={() => {
          setIsMuted(false);
          playWarningChime(false);
          showToast(
            "Audio Alert Active",
            "5-minute warning chime tested."
          );
        }}
      />

      {toast && (
        <div className="fixed bottom-4 right-4 z-50 max-w-sm w-full px-4 sm:px-0">
          <div className="border border-red-800/80 bg-[#111113] rounded-md p-3.5 shadow-2xl flex items-start gap-3">
            <Bell className="w-4 h-4 text-red-500 mt-0.5 shrink-0" />
            <div>
              <p className="text-xs font-semibold text-zinc-100">
                {toast.title}
              </p>
              <p className="text-[11px] text-zinc-400 mt-0.5">{toast.body}</p>
            </div>
          </div>
        </div>
      )}

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {!token || !customer ? (
          <div className="max-w-md mx-auto bg-[#111113] border border-zinc-800 rounded-md p-6 sm:p-8 mt-6">
            <div className="mb-6">
              <div className="w-10 h-10 rounded-md bg-zinc-950 border border-red-800/70 flex items-center justify-center mb-3">
                <UserRound className="w-5 h-5 text-red-500" />
              </div>
              <h2 className="text-lg font-bold text-zinc-100">
                Player Pass Portal
              </h2>
              <p className="text-xs text-zinc-400 mt-1">
                Sign in or create an account to access your personal QR pass and live timer.
              </p>
            </div>

            <div className="grid grid-cols-2 bg-[#09090b] p-1 rounded-md border border-zinc-800 mb-5">
              <button
                type="button"
                onClick={() => {
                  setAuthMode("login");
                  setAuthError(null);
                }}
                className={`py-1.5 rounded text-xs font-semibold transition-colors ${authMode === "login"
                  ? "bg-red-600 text-white"
                  : "text-zinc-400 hover:text-zinc-200"
                  }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode("register");
                  setAuthError(null);
                }}
                className={`py-1.5 rounded text-xs font-semibold transition-colors ${authMode === "register"
                  ? "bg-red-600 text-white"
                  : "text-zinc-400 hover:text-zinc-200"
                  }`}
              >
                New Player
              </button>
            </div>

            {authError && (
              <div className="mb-4 p-3 rounded-md bg-red-600-950/50 border border-red-800 text-xs text-red-300">
                {authError}
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-4">
              {authMode === "login" ? (
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Phone Number or Player ID
                  </label>
                  <input
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="9876543210 or CUST-1001"
                    className="w-full bg-[#09090b] border border-zinc-800 rounded-md px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-red-600"
                  />
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="Aarav Sharma"
                      className="w-full bg-[#09090b] border border-zinc-800 rounded-md px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-red-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      Mobile Number
                    </label>
                    <input
                      type="text"
                      required
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      placeholder="9876543210"
                      className="w-full bg-[#09090b] border border-zinc-800 rounded-md px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-red-600"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password (demo: player123)"
                  className="w-full bg-[#09090b] border border-zinc-800 rounded-md px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-red-600"
                />
              </div>

              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-2.5 rounded-md bg-red-600 hover:bg-red-600-700 disabled:opacity-50 text-white font-semibold text-xs tracking-wide transition-colors"
              >
                {authLoading
                  ? "Signing in..."
                  : authMode === "login"
                    ? "Open My QR Pass"
                    : "Create Account & QR Pass"}
              </button>
            </form>

            {demoPlayers.length > 0 && (
              <div className="mt-6 pt-5 border-t border-zinc-800">
                <p className="text-[11px] text-zinc-500 mb-2.5">
                  Quick Demo Login (Password:{" "}
                  <span className="font-mono text-zinc-300">player123</span>)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {demoPlayers.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => void handleQuickDemoLogin(p.phone)}
                      className="px-2.5 py-1.5 rounded bg-[#09090b] hover:border-red-700 border border-zinc-800 text-[11px] text-zinc-300 font-medium transition-colors"
                    >
                      {p.name}{" "}
                      <span className="text-red-400 font-mono">
                        {p.customerCode}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            {isFiveMinWarning && activeSession && (
              <div className="bg-red-600-950/90 border border-red-600 rounded-md p-4 text-zinc-100">
                <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-md bg-red-600 flex items-center justify-center shrink-0">
                      <Hourglass className="w-5 h-5 text-white" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-white">
                        5 Minutes Remaining
                      </h3>
                      <p className="text-xs text-red-200 mt-0.5">
                        Your session on{" "}
                        <span className="font-mono font-bold">
                          {activeSession.consoleId}
                        </span>{" "}
                        has {formatCountdown(remainingMs)} left. Visit the counter to extend.
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => void handleAcknowledgeAlarm()}
                    className="px-3.5 py-2 rounded-md bg-white text-zinc-950 font-semibold text-xs hover:bg-zinc-200 transition-colors flex items-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5" /> Acknowledge
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Digital QR Pass Card */}
              <div className="lg:col-span-5 bg-[#111113] border border-zinc-800 rounded-md p-6 flex flex-col items-center text-center">
                <div className="w-full flex items-center justify-between pb-4 mb-5 border-b border-zinc-800">
                  <span className="px-2 py-0.5 rounded bg-zinc-950 border border-red-800/70 text-red-400 text-xs font-mono font-semibold">
                    {customer.customerCode}
                  </span>
                  <button
                    onClick={handleLogout}
                    className="text-xs text-zinc-400 hover:text-red-400 transition-colors flex items-center gap-1"
                  >
                    <LogOut className="w-3.5 h-3.5" /> Logout
                  </button>
                </div>

                <h2 className="text-lg font-bold text-zinc-100">
                  {customer.name}
                </h2>
                <p className="text-xs text-zinc-400 font-mono mb-5">
                  {customer.phone}
                </p>

                <div className="bg-white p-3.5 rounded-md mb-4 border border-zinc-700">
                  <QRCodeSVG
                    value={qrPayload}
                    size={180}
                    level="M"
                    bgColor="#ffffff"
                    fgColor="#09090b"
                  />
                </div>

                <p className="text-xs text-zinc-400 max-w-xs leading-relaxed">
                  Present this QR pass at the counter to mark check-in and start your console timer.
                </p>

                <div className="mt-6 w-full pt-4 border-t border-zinc-800 flex items-center justify-around text-xs">
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-zinc-500">
                      Sessions
                    </p>
                    <p className="font-bold text-zinc-100 text-base font-mono mt-0.5 tabular-nums">
                      {dashboard.sessions.length}
                    </p>
                  </div>
                  <div className="h-8 w-px bg-zinc-800" />
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-zinc-500">
                      Status
                    </p>
                    <p className="font-semibold text-red-400 text-xs mt-1">
                      {activeSession ? "Active" : "Checked Out"}
                    </p>
                  </div>
                </div>
              </div>

              {/* Live Session Status & History */}
              <div className="lg:col-span-7 space-y-6">
                <div className="bg-[#111113] border border-zinc-800 rounded-md p-6">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-4 flex items-center gap-2">
                    <Clock className="w-3.5 h-3.5 text-red-500" />
                    <span>Live Session Status</span>
                  </h3>

                  {!activeSession ? (
                    <div className="py-10 text-center bg-[#09090b] rounded-md border border-zinc-800/80">
                      <MonitorOff className="w-7 h-7 text-zinc-600 mx-auto mb-2" />
                      <p className="text-sm font-medium text-zinc-300">
                        No Active Console Session
                      </p>
                      <p className="text-xs text-zinc-500 mt-1">
                        Have the counter attendant scan your QR pass to start playing.
                      </p>
                    </div>
                  ) : (
                    <div className="bg-[#09090b] border border-red-900/70 rounded-md p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                        <div className="flex items-center gap-3">
                          <span className="px-2.5 py-1 rounded bg-red-600/15 text-red-400 font-bold font-mono text-xs border border-red-800/70">
                            {activeSession.consoleId}
                          </span>
                          <div>
                            <p className="text-[11px] text-zinc-500">
                              Check-In
                            </p>
                            <p className="text-xs font-semibold text-zinc-100 font-mono">
                              {formatShortTime(activeSession.checkInTime)}
                            </p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="text-[11px] text-zinc-500">
                            Scheduled End
                          </p>
                          <p className="text-xs font-semibold text-zinc-200 font-mono">
                            {formatShortTime(activeSession.endTime)}
                          </p>
                        </div>
                      </div>

                      <div className="my-4 py-5 bg-[#111113] rounded-md border border-zinc-800 text-center">
                        <p className="text-[10px] uppercase tracking-widest text-zinc-500 mb-1">
                          Time Remaining
                        </p>
                        <div
                          className={`text-4xl sm:text-5xl font-bold font-mono tracking-tight tabular-nums ${remainingMs <= 5 * 60 * 1000
                            ? "text-red-500"
                            : "text-zinc-100"
                            }`}
                        >
                          {formatCountdown(remainingMs)}
                        </div>
                        <div className="max-w-md mx-auto mt-4 px-6">
                          <div className="w-full h-1.5 bg-zinc-800 rounded-sm overflow-hidden">
                            <div
                              className="h-full bg-red-600 transition-all duration-500"
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-xs text-zinc-400">
                        <span>
                          Duration:{" "}
                          <strong className="text-zinc-200">
                            {formatDurationLabel(activeSession.durationMins)}
                          </strong>
                        </span>
                        <span>
                          Total:{" "}
                          <strong className="text-zinc-100 font-mono">
                            ₹{activeSession.totalPrice}
                          </strong>
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Personal Session History */}
                <div className="bg-[#111113] border border-zinc-800 rounded-md p-6">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-4">
                    Recent Sessions
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-zinc-800 text-[11px] uppercase text-zinc-500">
                          <th className="pb-2.5 pr-2.5 font-medium">Console</th>
                          <th className="pb-2.5 pr-2.5 font-medium">Date &amp; Time</th>
                          <th className="pb-2.5 pr-2.5 font-medium">Duration</th>
                          <th className="pb-2.5 pr-2.5 font-medium">Status</th>
                          <th className="pb-2.5 pr-2.5 font-medium text-right">
                            Amount
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-800/70 text-xs">
                        {dashboard.sessions.length === 0 ? (
                          <tr>
                            <td
                              colSpan={5}
                              className="py-6 text-center text-zinc-500"
                            >
                              No session history yet.
                            </td>
                          </tr>
                        ) : (
                          dashboard.sessions.map((s) => (
                            <tr key={s.id}>
                              <td className="py-2.5 font-semibold font-mono text-zinc-200">
                                {s.consoleId}
                              </td>
                              <td className="py-2.5 pr-2.5 text-zinc-400 font-mono">
                                {new Date(s.checkInTime).toLocaleDateString()}{" "}
                                {formatShortTime(s.checkInTime)}
                              </td>
                              <td className="py-2.5 text-zinc-300">
                                {formatDurationLabel(s.durationMins)}
                              </td>
                              <td className="py-2.5">
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase ${s.status === "ACTIVE"
                                    ? "bg-red-600/15 text-red-400 border border-red-800/60"
                                    : "bg-zinc-900 text-zinc-400 border border-zinc-800"
                                    }`}
                                >
                                  {s.status}
                                </span>
                              </td>
                              <td className="py-2.5 text-right font-mono text-zinc-200 font-semibold">
                                ₹{s.totalPrice}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
