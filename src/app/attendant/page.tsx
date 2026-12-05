"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  QrCode,
  Camera,
  Clock,
  Tv,
  AlertTriangle,
  UserPlus,
  LogOut,
  Wrench,
  Bell,
  X,
  CalendarClock,
  Check,
  MessageCircle,
  Play,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { AssignSessionModal } from "@/components/AssignSessionModal";

const QrCameraScanner = dynamic(
  () =>
    import("@/components/QrCameraScanner").then((m) => m.QrCameraScanner),
  { ssr: false }
);
import {
  apiRequest,
  getApiBase,
  type ConsoleRecord,
  type CustomerProfile,
  type PreBookingRecord,
  type StaffProfile,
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

const STAFF_TOKEN_KEY = "nexusplay_staff_token";

interface ConsolesResponse {
  serverTime: string;
  rates: { PS5: number; PS4: number };
  warningMinutes: number;
  consoles: ConsoleRecord[];
}

interface CustomerListItem extends CustomerProfile {
  sessions: Array<{ id: number; consoleId: string; endTime: string }>;
}

export default function AttendantCounterPage() {
  const [token, setToken] = useState<string | null>(null);
  const [staff, setStaff] = useState<StaffProfile | null>(null);

  const [username, setUsername] = useState("attendant");
  const [password, setPassword] = useState("attendant123");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginLoading, setLoginLoading] = useState(false);

  const [consoles, setConsoles] = useState<ConsoleRecord[]>([]);
  const [rates, setRates] = useState({ PS5: 150, PS4: 100 });
  const [customers, setCustomers] = useState<CustomerListItem[]>([]);
  const [bookings, setBookings] = useState<PreBookingRecord[]>([]);
  const [bookingConsoleOverrides, setBookingConsoleOverrides] = useState<
    Record<number, string>
  >({});
  const [confirmingBookingId, setConfirmingBookingId] = useState<number | null>(
    null
  );
  const [startingBookingId, setStartingBookingId] = useState<number | null>(
    null
  );
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [showCamera, setShowCamera] = useState(false);
  const [manualInput, setManualInput] = useState("");
  const [pendingScan, setPendingScan] = useState<{
    customer: CustomerProfile;
    markedCheckInTime: string;
  } | null>(null);
  const [showNewCustModal, setShowNewCustModal] = useState(false);
  const [newCustName, setNewCustName] = useState("");
  const [newCustPhone, setNewCustPhone] = useState("");

  const [isMuted, setIsMuted] = useState(false);
  const [silencedSessionIds, setSilencedSessionIds] = useState<Set<number>>(
    () => new Set()
  );
  const [toast, setToast] = useState<{
    title: string;
    body: string;
    variant?: "info" | "warning" | "error" | "success";
  } | null>(null);
  const lastWarnedIdsRef = useRef<Set<number>>(new Set());

  const showToast = useCallback(
    (
      title: string,
      body: string,
      variant: "info" | "warning" | "error" | "success" = "info"
    ) => {
      setToast({ title, body, variant });
      setTimeout(() => {
        setToast((prev) => (prev?.title === title ? null : prev));
      }, 4500);
    },
    []
  );

  const loadFloorData = useCallback(async (authToken: string) => {
    try {
      const [consoleRes, custRes, bookingsRes] = await Promise.all([
        apiRequest<ConsolesResponse>("/consoles", {}, authToken),
        apiRequest<{ customers: CustomerListItem[] }>(
          "/customers",
          {},
          authToken
        ),
        apiRequest<{ bookings: PreBookingRecord[] }>(
          "/bookings",
          {},
          authToken
        ),
      ]);
      const serverMs = new Date(consoleRes.serverTime).getTime();
      setClockOffsetMs(serverMs - Date.now());
      setConsoles(consoleRes.consoles);
      setRates(consoleRes.rates);
      setCustomers(custRes.customers);
      setBookings(bookingsRes.bookings);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg.includes("Authentication") || msg.includes("Invalid")) {
        localStorage.removeItem(STAFF_TOKEN_KEY);
        setToken(null);
        setStaff(null);
      }
    }
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem(STAFF_TOKEN_KEY);
    if (!saved) return;

    apiRequest<{ kind: string; staff?: StaffProfile }>("/auth/me", {}, saved)
      .then((res) => {
        if (res.kind === "STAFF" && res.staff) {
          setToken(saved);
          setStaff(res.staff);
          void loadFloorData(saved);
        }
      })
      .catch(() => {
        localStorage.removeItem(STAFF_TOKEN_KEY);
      });
  }, [loadFloorData]);

  useEffect(() => {
    if (!token) return;
    const es = new EventSource(
      `${getApiBase()}/events?token=${encodeURIComponent(token)}`
    );

    const refresh = () => {
      void loadFloorData(token);
    };

    es.addEventListener("session_started", refresh);
    es.addEventListener("session_updated", refresh);
    es.addEventListener("session_ended", refresh);
    es.addEventListener("console_updated", refresh);
    es.addEventListener("rates_updated", refresh);
    es.addEventListener("alarm_acknowledged", refresh);
    es.addEventListener("booking_confirmed", refresh);
    es.addEventListener("booking_started", refresh);
    es.addEventListener("booking_cancelled", refresh);
    es.addEventListener("booking_created", (ev) => {
      playWarningChime(isMuted);
      try {
        const data = JSON.parse((ev as MessageEvent).data) as {
          customerName?: string;
          consoleId?: string;
          bookingCode?: string;
        };
        showToast(
          "New Customer Pre-Booking",
          `${data.customerName ?? "Customer"} requested ${
            data.consoleId ?? "station"
          } (${data.bookingCode ?? ""}).`,
          "info"
        );
      } catch {
        // ignore
      }
      refresh();
    });

    es.addEventListener("session_expired", (ev) => {
      playWarningChime(isMuted);
      try {
        const data = JSON.parse((ev as MessageEvent).data) as {
          message: string;
        };
        showToast("Session Ended", data.message, "warning");
      } catch {
        // ignore
      }
      refresh();
    });

    es.addEventListener("five_minute_warning", (ev) => {
      playWarningChime(isMuted);
      try {
        const data = JSON.parse((ev as MessageEvent).data) as {
          title: string;
          message: string;
        };
        triggerDesktopNotification(data.title, data.message);
        showToast(data.title, data.message, "warning");
      } catch {
        // ignore
      }
      refresh();
    });

    const poll = setInterval(refresh, 10000);
    return () => {
      es.close();
      clearInterval(poll);
    };
  }, [token, isMuted, loadFloorData, showToast]);

  useEffect(() => {
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const adjustedNow = nowMs + clockOffsetMs;
  const activeConsoles = consoles.filter(
    (c) => c.status === "OCCUPIED" && c.activeSession
  );

  const warningItems = activeConsoles
    .map((c) => {
      const s = c.activeSession!;
      const remainingMs = Math.max(
        0,
        new Date(s.endTime).getTime() - adjustedNow
      );
      return { console: c, session: s, remainingMs };
    })
    .filter(
      (w) =>
        w.remainingMs > 0 &&
        w.remainingMs <= 5 * 60 * 1000 &&
        !w.session.alarmAcknowledged &&
        !silencedSessionIds.has(w.session.id)
    );

  useEffect(() => {
    for (const w of warningItems) {
      if (!lastWarnedIdsRef.current.has(w.session.id)) {
        lastWarnedIdsRef.current.add(w.session.id);
        playWarningChime(isMuted);
      }
    }
  }, [warningItems, isMuted]);

  const handleStaffLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoginLoading(true);
    try {
      void requestDesktopNotificationPermission();
      const res = await apiRequest<{ token: string; staff: StaffProfile }>(
        "/auth/staff/login",
        {
          method: "POST",
          body: JSON.stringify({ username, password }),
        }
      );
      localStorage.setItem(STAFF_TOKEN_KEY, res.token);
      setToken(res.token);
      setStaff(res.staff);
      await loadFloorData(res.token);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoginLoading(false);
    }
  };

  const handleScanPayload = useCallback(
    async (payload: string) => {
      if (!token) return;
      try {
        const res = await apiRequest<{
          verified: boolean;
          markedCheckInTime: string;
          customer: CustomerProfile;
        }>(
          "/customers/scan-qr",
          {
            method: "POST",
            body: JSON.stringify({ payload }),
          },
          token
        );
        setShowCamera(false);
        setManualInput("");
        playWarningChime(isMuted);
        setPendingScan({
          customer: res.customer,
          markedCheckInTime: res.markedCheckInTime,
        });
      } catch (err) {
        showToast(
          "Scan Failed",
          err instanceof Error ? err.message : "Invalid QR",
          "error"
        );
      }
    },
    [token, isMuted, showToast]
  );

  const handleConfirmSession = async (
    consoleId: string,
    durationMins: number
  ) => {
    if (!token || !pendingScan) return;
    try {
      await apiRequest(
        "/sessions",
        {
          method: "POST",
          body: JSON.stringify({
            customerId: pendingScan.customer.id,
            consoleId,
            durationMins,
            checkInTime: pendingScan.markedCheckInTime,
          }),
        },
        token
      );
      showToast(
        "Session Started",
        `${pendingScan.customer.name} assigned to ${consoleId}.`,
        "success"
      );
      setPendingScan(null);
      await loadFloorData(token);
    } catch (err) {
      showToast(
        "Could Not Start Session",
        err instanceof Error ? err.message : "Error",
        "error"
      );
    }
  };

  const handleLaunchDemo = async () => {
    if (!token) return;
    try {
      const res = await apiRequest<{
        session: { consoleId: string; customer?: { name: string } };
      }>("/sessions/quick-demo", { method: "POST" }, token);
      showToast(
        "5m 15s Test Started",
        `${res.session.customer?.name ?? "Player"} on ${res.session.consoleId
        }. 5-min alarm fires in 15s.`,
        "info"
      );
      await loadFloorData(token);
    } catch (err) {
      showToast(
        "Demo Error",
        err instanceof Error ? err.message : "Could not launch demo",
        "error"
      );
    }
  };

  const handleExtend = async (sessionId: number, extraMins: number) => {
    if (!token) return;
    try {
      await apiRequest(
        `/sessions/${sessionId}/extend`,
        {
          method: "POST",
          body: JSON.stringify({ extraMins }),
        },
        token
      );
      setSilencedSessionIds((prev) => {
        const next = new Set(prev);
        next.delete(sessionId);
        return next;
      });
      showToast(
        "Session Extended",
        `Added +${extraMins} mins.`,
        "success"
      );
      await loadFloorData(token);
    } catch (err) {
      showToast(
        "Extend Failed",
        err instanceof Error ? err.message : "Error",
        "error"
      );
    }
  };

  const handleEndSession = async (sessionId: number) => {
    if (!token) return;
    try {
      await apiRequest(`/sessions/${sessionId}/end`, { method: "POST" }, token);
      showToast("Session Ended", "Station is now available.", "info");
      await loadFloorData(token);
    } catch (err) {
      showToast(
        "Error",
        err instanceof Error ? err.message : "Could not end session",
        "error"
      );
    }
  };

  const handleAcknowledgeAll = async () => {
    if (!token) return;
    const ids = warningItems.map((w) => w.session.id);
    setSilencedSessionIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.add(id));
      return next;
    });
    await Promise.all(
      ids.map((id) =>
        apiRequest(`/sessions/${id}/acknowledge`, { method: "POST" }, token).catch(
          () => { }
        )
      )
    );
    showToast("Alarm Silenced", "5-minute warning acknowledged.", "info");
  };

  const handleCreateWalkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    try {
      const res = await apiRequest<{ customer: CustomerProfile }>(
        "/customers",
        {
          method: "POST",
          body: JSON.stringify({ name: newCustName, phone: newCustPhone }),
        },
        token
      );
      setShowNewCustModal(false);
      setNewCustName("");
      setNewCustPhone("");
      await loadFloorData(token);
      setPendingScan({
        customer: res.customer,
        markedCheckInTime: new Date().toISOString(),
      });
    } catch (err) {
      showToast(
        "Registration Failed",
        err instanceof Error ? err.message : "Error",
        "error"
      );
    }
  };

  const buildBookingWhatsAppUrl = (b: PreBookingRecord, consoleIdOverride?: string) => {
    const rawPhone = b.customer?.phone ?? "";
    const digits = rawPhone.replace(/\D/g, "");
    const phone = digits.length === 10 ? `91${digits}` : digits;
    const cId = consoleIdOverride ?? b.consoleId;
    const cName =
      consoles.find((c) => c.id === cId)?.name ?? b.console?.name ?? cId;
    const slotTime = b.preferredTime
      ? formatShortTime(b.preferredTime)
      : b.confirmedAt
      ? formatShortTime(b.confirmedAt)
      : "today";
    const msg = `Hi ${b.customer?.name ?? "Player"}, your slot booking (${b.bookingCode}) is confirmed today at ${slotTime} with ${cId} (${cName}) for ${formatDurationLabel(b.durationMins)}. Please arrive on time at Trigon Gaming!`;
    return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
  };

  const handleConfirmBooking = async (booking: PreBookingRecord) => {
    if (!token) return;
    const chosenConsoleId =
      bookingConsoleOverrides[booking.id] ?? booking.consoleId;
    setConfirmingBookingId(booking.id);
    try {
      const res = await apiRequest<{
        booking: PreBookingRecord;
        whatsappUrl: string;
        whatsappMessage: string;
      }>(
        `/bookings/${booking.id}/confirm`,
        {
          method: "POST",
          body: JSON.stringify({ consoleId: chosenConsoleId }),
        },
        token
      );
      showToast(
        "Booking Confirmed",
        `Confirmed ${booking.customer?.name ?? "Customer"} on ${chosenConsoleId}. Opening WhatsApp confirmation...`,
        "success"
      );
      if (res.whatsappUrl) {
        window.open(res.whatsappUrl, "_blank", "noopener,noreferrer");
      }
      await loadFloorData(token);
    } catch (err) {
      showToast(
        "Cannot Confirm Booking",
        err instanceof Error ? err.message : "Could not confirm booking",
        "error"
      );
    } finally {
      setConfirmingBookingId(null);
    }
  };

  const handleStartConfirmedBooking = async (booking: PreBookingRecord) => {
    if (!token) return;
    const chosenConsoleId =
      bookingConsoleOverrides[booking.id] ?? booking.consoleId;
    setStartingBookingId(booking.id);
    try {
      await apiRequest(
        `/bookings/${booking.id}/start`,
        {
          method: "POST",
          body: JSON.stringify({ consoleId: chosenConsoleId }),
        },
        token
      );
      showToast(
        "Timer Started",
        `${booking.customer?.name ?? "Customer"} started on ${chosenConsoleId}.`,
        "success"
      );
      await loadFloorData(token);
    } catch (err) {
      showToast(
        "Cannot Start Timer",
        err instanceof Error ? err.message : "Station unavailable",
        "error"
      );
    } finally {
      setStartingBookingId(null);
    }
  };

  const handleCancelBooking = async (bookingId: number) => {
    if (!token) return;
    try {
      await apiRequest(
        `/bookings/${bookingId}/cancel`,
        { method: "POST" },
        token
      );
      showToast("Booking Cancelled", "Pre-booking marked cancelled.", "info");
      await loadFloorData(token);
    } catch (err) {
      showToast(
        "Cancel Failed",
        err instanceof Error ? err.message : "Error",
        "error"
      );
    }
  };

  const ps5Total = consoles.filter((c) => c.type === "PS5").length;
  const ps4Total = consoles.filter((c) => c.type === "PS4").length;
  const ps5Free = consoles.filter(
    (c) => c.type === "PS5" && c.status === "AVAILABLE"
  ).length;
  const ps4Free = consoles.filter(
    (c) => c.type === "PS4" && c.status === "AVAILABLE"
  ).length;

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar
        activeCount={activeConsoles.length}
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
            "Audio Alert Tested",
            "5-minute warning chime is active.",
            "info"
          );
        }}
      />

      {warningItems.length > 0 && (
        <div className="bg-red-600-950 border-b border-red-600 text-zinc-100 px-4 py-3">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <span className="flex h-8 w-8 rounded bg-red-600 items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4 text-white" />
              </span>
              <div>
                <p className="font-bold text-sm text-white">
                  5-Minute Session Alert ({warningItems.length} Station
                  {warningItems.length > 1 ? "s" : ""})
                </p>
                <p className="text-xs text-red-200 font-mono">
                  {warningItems
                    .map(
                      (w) =>
                        `${w.console.id} (${w.session.customer?.name ?? "Player"
                        } - ${formatCountdown(w.remainingMs)})`
                    )
                    .join(" | ")}
                </p>
              </div>
            </div>
            <button
              onClick={() => void handleAcknowledgeAll()}
              className="px-3 py-1.5 rounded bg-white text-zinc-950 font-semibold text-xs hover:bg-zinc-200 transition-colors"
            >
              Acknowledge / Silence
            </button>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-4 right-4 z-50 max-w-sm w-full px-4 sm:px-0">
          <div
            className={`border rounded-md p-3.5 shadow-2xl flex items-start gap-3 bg-[#111113] ${toast.variant === "error" || toast.variant === "warning"
              ? "border-red-600"
              : "border-zinc-700"
              }`}
          >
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
        {!token || !staff ? (
          <div className="max-w-md mx-auto bg-[#111113] border border-zinc-800 rounded-md p-6 sm:p-8 mt-6">
            <div className="mb-6">
              <div className="w-10 h-10 rounded-md bg-zinc-950 border border-red-800/70 flex items-center justify-center mb-3">
                <QrCode className="w-5 h-5 text-red-500" />
              </div>
              <h2 className="text-lg font-bold text-zinc-100">
                Attendant Counter Login
              </h2>
              <p className="text-xs text-zinc-400 mt-1">
                Sign in with Attendant or Admin credentials to scan QR passes.
              </p>
            </div>

            {loginError && (
              <div className="mb-4 p-3 rounded-md bg-red-600-950/50 border border-red-800 text-xs text-red-300">
                {loginError}
              </div>
            )}

            <form onSubmit={handleStaffLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Username
                </label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full bg-[#09090b] border border-zinc-800 rounded-md px-3.5 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-red-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Password
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-[#09090b] border border-zinc-800 rounded-md px-3.5 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-red-600"
                />
              </div>
              <button
                type="submit"
                disabled={loginLoading}
                className="w-full py-2.5 rounded-md bg-red-600 hover:bg-red-600-700 text-white font-semibold text-xs tracking-wide transition-colors"
              >
                {loginLoading ? "Signing in..." : "Open Attendant Counter"}
              </button>
              <p className="text-[11px] text-zinc-500 text-center font-mono">
                attendant / attendant123 &middot; admin / admin123
              </p>
            </form>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>
                Operator: <strong className="text-zinc-100">{staff.name}</strong>{" "}
                <span className="font-mono text-red-400">({staff.role})</span>
              </span>
              <button
                onClick={() => {
                  localStorage.removeItem(STAFF_TOKEN_KEY);
                  setToken(null);
                  setStaff(null);
                }}
                className="flex items-center gap-1 text-zinc-400 hover:text-red-400 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" /> Sign Out
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left: QR Scanner & Check-In */}
              <div className="lg:col-span-5 bg-[#111113] border border-zinc-800 rounded-md p-5 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded bg-zinc-950 border border-zinc-800 flex items-center justify-center text-red-500">
                        <QrCode className="w-4 h-4" />
                      </div>
                      <div>
                        <h2 className="font-semibold text-sm text-zinc-100">
                          Customer QR Check-In
                        </h2>
                        <p className="text-[11px] text-zinc-400">
                          Scan pass to mark name, time &amp; console
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowCamera((v) => !v)}
                      className="px-3 py-1.5 rounded bg-red-600 hover:bg-red-600-700 text-white font-semibold text-xs transition-colors flex items-center gap-1.5"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>{showCamera ? "Hide Camera" : "Open Camera"}</span>
                    </button>
                  </div>

                  {showCamera && (
                    <QrCameraScanner
                      onScanSuccess={(text) => void handleScanPayload(text)}
                      onClose={() => setShowCamera(false)}
                    />
                  )}

                  <div className="mb-4">
                    <label className="block text-[11px] font-medium uppercase tracking-wider text-zinc-500 mb-1.5">
                      Manual Player ID / QR Payload
                    </label>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleScanPayload(manualInput);
                      }}
                      className="flex gap-2"
                    >
                      <input
                        type="text"
                        value={manualInput}
                        onChange={(e) => setManualInput(e.target.value)}
                        placeholder="CUST-1001 or QR JSON"
                        className="flex-1 bg-[#09090b] border border-zinc-800 rounded-md px-3 py-2 text-xs text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-red-600 font-mono"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-semibold text-zinc-200 transition-colors"
                      >
                        Scan
                      </button>
                    </form>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider">
                        Registered Players
                      </span>
                      <span className="text-[11px] text-zinc-500">
                        Click to mark entry
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
                      {customers.map((c) => {
                        const isPlaying = c.sessions && c.sessions.length > 0;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            disabled={isPlaying}
                            onClick={() =>
                              void handleScanPayload(c.customerCode)
                            }
                            className={`flex items-center justify-between p-2.5 rounded-md border text-left transition-colors ${isPlaying
                              ? "bg-black/30 border-zinc-800/60 opacity-45 cursor-not-allowed"
                              : "bg-[#09090b] hover:border-red-700 border-zinc-800"
                              }`}
                          >
                            <div className="truncate pr-2">
                              <p className="text-xs font-semibold text-zinc-100 truncate">
                                {c.name}
                              </p>
                              <p className="text-[11px] font-mono text-zinc-500">
                                {c.customerCode}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-mono uppercase ${isPlaying
                                ? "bg-red-600/15 text-red-400"
                                : "bg-zinc-900 text-zinc-300 border border-zinc-800"
                                }`}
                            >
                              {isPlaying ? "Active" : "Scan"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-zinc-800 flex items-center justify-between text-xs text-zinc-500">
                  <span>Live sync enabled</span>
                  <button
                    type="button"
                    onClick={() => setShowNewCustModal(true)}
                    className="text-red-400 hover:text-red-300 font-semibold flex items-center gap-1"
                  >
                    <UserPlus className="w-3.5 h-3.5" /> Register Walk-In
                  </button>
                </div>
              </div>

              {/* Right: Live Floor Telemetry */}
              <div className="lg:col-span-7 bg-[#111113] border border-zinc-800 rounded-md p-5 flex flex-col justify-between">
                <div>
                  <div className="mb-4">
                    <h2 className="font-semibold text-sm text-zinc-100">
                      Floor Overview
                    </h2>
                    {/* <p className="text-[11px] text-zinc-400">
                      2x PS5 and 4x PS4 availability &amp; 5-minute alert status
                    </p> */}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
                    <div className="bg-[#09090b] border border-zinc-800 rounded-md p-3.5 flex items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px] uppercase tracking-wider text-zinc-500">
                          PS5 Free
                        </p>
                        <p className="text-xl font-bold text-zinc-100 mt-1 font-mono tabular-nums">
                          {ps5Free} / {ps5Total}
                        </p>
                        <p className="text-[11px] text-zinc-500 font-mono mt-0.5">
                          ₹{rates.PS5}/hr
                        </p>
                      </div>
                      <img
                        src="/assets/ps5.png"
                        alt="PlayStation 5"
                        className="h-12 w-auto object-contain shrink-0"
                      />
                    </div>
                    <div className="bg-[#09090b] border border-zinc-800 rounded-md p-3.5 flex items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px] uppercase tracking-wider text-zinc-500">
                          PS4 Free
                        </p>
                        <p className="text-xl font-bold text-zinc-100 mt-1 font-mono tabular-nums">
                          {ps4Free} / {ps4Total}
                        </p>
                        <p className="text-[11px] text-zinc-500 font-mono mt-0.5">
                          ₹{rates.PS4}/hr
                        </p>
                      </div>
                      <img
                        src="/assets/ps4.png"
                        alt="PlayStation 4"
                        className="h-12 w-auto object-contain shrink-0"
                      />
                    </div>
                    <div className="bg-[#09090b] border border-zinc-800 rounded-md p-3.5">
                      <p className="text-[11px] uppercase tracking-wider text-zinc-500">
                        Active
                      </p>
                      <p className="text-xl font-bold text-zinc-100 mt-1 font-mono tabular-nums">
                        {activeConsoles.length}
                      </p>
                      <p className="text-[11px] text-zinc-500 mt-0.5">
                        Occupied units
                      </p>
                    </div>
                    <div className="bg-[#09090b] border border-zinc-800 rounded-md p-3.5">
                      <p className="text-[11px] uppercase tracking-wider text-zinc-500">
                        5m Alerts
                      </p>
                      <p
                        className={`text-xl font-bold mt-1 font-mono tabular-nums ${warningItems.length > 0
                          ? "text-red-500"
                          : "text-zinc-100"
                          }`}
                      >
                        {warningItems.length}
                      </p>
                      <p className="text-[11px] text-zinc-500 mt-0.5">
                        Ending soon
                      </p>
                    </div>
                  </div>
                </div>

                {/* <div className="bg-[#09090b] border border-zinc-800 rounded-md p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <Clock className="w-4 h-4 text-red-500 shrink-0" />
                    <div>
                      <p className="text-xs font-semibold text-zinc-100">
                        5-Minute Alarm Test (5m 15s Session)
                      </p>
                      <p className="text-[11px] text-zinc-400">
                        Launches a 5m 15s session so the 5-minute alert triggers in 15 seconds on both ends.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleLaunchDemo()}
                    className="shrink-0 px-3 py-1.5 rounded bg-zinc-900 hover:border-red-600 border border-zinc-700 text-zinc-100 font-semibold text-xs transition-colors"
                  >
                    Launch Test
                  </button>
                </div> */}
              </div>
            </div>

            {/* Customer Pre-Bookings Queue (Step 1: Confirm + WhatsApp, Step 2: Start Timer on Arrival) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Pending Requests */}
              <div className="bg-[#111113] border border-zinc-800 rounded-md p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
                      <CalendarClock className="w-4 h-4 text-red-500" />
                      <span>Pending Pre-Bookings</span>
                      <span className="px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800 text-[11px] font-mono text-red-400">
                        {bookings.filter((b) => b.status === "PENDING").length}
                      </span>
                    </h3>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      Step 1: Confirm slot &amp; send WhatsApp message to customer.
                    </p>
                  </div>
                </div>

                {bookings.filter((b) => b.status === "PENDING").length === 0 ? (
                  <div className="py-6 text-center bg-[#09090b] border border-zinc-800/80 rounded-md text-xs text-zinc-500">
                    No pending pre-booking requests.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {bookings
                      .filter((b) => b.status === "PENDING")
                      .map((b) => {
                        const chosenId =
                          bookingConsoleOverrides[b.id] ?? b.consoleId;

                        return (
                          <div
                            key={b.id}
                            className="bg-[#09090b] border border-zinc-800 rounded-md p-4 flex flex-col justify-between gap-3"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-bold text-zinc-100">
                                    {b.customer?.name ?? "Customer"}
                                  </span>
                                  <span className="font-mono text-[11px] text-red-400">
                                    {b.customer?.customerCode}
                                  </span>
                                </div>
                                <p className="text-[11px] font-mono text-zinc-400 mt-0.5">
                                  {b.customer?.phone} &middot; {b.bookingCode}
                                </p>
                              </div>
                              <span className="px-2 py-0.5 rounded bg-red-600/15 border border-red-800/60 text-red-400 font-mono text-[10px] uppercase">
                                Pending
                              </span>
                            </div>

                            <div className="grid grid-cols-2 gap-2 text-xs bg-[#111113] p-2.5 rounded border border-zinc-800">
                              <div>
                                <p className="text-[10px] uppercase text-zinc-500">
                                  Duration / Fee
                                </p>
                                <p className="font-mono text-zinc-200 mt-0.5">
                                  {formatDurationLabel(b.durationMins)} &middot; ₹
                                  {b.estimatedPrice}
                                </p>
                              </div>
                              <div>
                                <p className="text-[10px] uppercase text-zinc-500">
                                  Assign Station
                                </p>
                                <select
                                  value={chosenId}
                                  onChange={(e) =>
                                    setBookingConsoleOverrides((prev) => ({
                                      ...prev,
                                      [b.id]: e.target.value,
                                    }))
                                  }
                                  className="mt-0.5 w-full bg-[#09090b] border border-zinc-700 rounded px-2 py-0.5 text-xs font-mono text-zinc-100 focus:outline-none focus:border-red-600"
                                >
                                  {consoles
                                    .filter((c) => c.status !== "MAINTENANCE")
                                    .map((c) => (
                                      <option key={c.id} value={c.id}>
                                        {c.id} ({c.status})
                                      </option>
                                    ))}
                                </select>
                              </div>
                            </div>

                            {(b.preferredTime || b.notes) && (
                              <p className="text-[11px] text-zinc-400">
                                {b.preferredTime
                                  ? `Slot: ${formatShortTime(b.preferredTime)}`
                                  : ""}
                                {b.preferredTime && b.notes ? " · " : ""}
                                {b.notes ?? ""}
                              </p>
                            )}

                            <div className="flex items-center justify-between gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => void handleCancelBooking(b.id)}
                                className="px-3 py-1.5 rounded bg-zinc-900 hover:border-red-700 border border-zinc-800 text-zinc-400 hover:text-red-400 text-xs font-medium transition-colors"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={confirmingBookingId === b.id}
                                onClick={() => void handleConfirmBooking(b)}
                                className="flex-1 py-1.5 px-3 rounded bg-red-600 hover:bg-red-700 disabled:opacity-45 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                {confirmingBookingId === b.id
                                  ? "Confirming..."
                                  : "Confirm & Send WhatsApp"}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>

              {/* Confirmed Bookings — Ready to Start When Customer Appears */}
              <div className="bg-[#111113] border border-zinc-800 rounded-md p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
                      <Check className="w-4 h-4 text-green-400" />
                      <span>Confirmed Bookings</span>
                      <span className="px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800 text-[11px] font-mono text-green-400">
                        {bookings.filter((b) => b.status === "CONFIRMED").length}
                      </span>
                    </h3>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      Step 2: Start timer when the confirmed customer arrives at the shop.
                    </p>
                  </div>
                </div>

                {bookings.filter((b) => b.status === "CONFIRMED").length === 0 ? (
                  <div className="py-6 text-center bg-[#09090b] border border-zinc-800/80 rounded-md text-xs text-zinc-500">
                    No confirmed bookings waiting for arrival.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {bookings
                      .filter((b) => b.status === "CONFIRMED")
                      .map((b) => {
                        const availableConsoles = consoles.filter(
                          (c) => c.status === "AVAILABLE"
                        );
                        const chosenId =
                          bookingConsoleOverrides[b.id] ?? b.consoleId;
                        const chosenConsole = consoles.find(
                          (c) => c.id === chosenId
                        );
                        const canStart = chosenConsole?.status === "AVAILABLE";

                        return (
                          <div
                            key={b.id}
                            className="bg-[#09090b] border border-zinc-800 rounded-md p-4 flex flex-col justify-between gap-3"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-bold text-zinc-100">
                                    {b.customer?.name ?? "Customer"}
                                  </span>
                                  <span className="font-mono text-[11px] text-zinc-400">
                                    {b.customer?.customerCode}
                                  </span>
                                </div>
                                <p className="text-[11px] font-mono text-zinc-400 mt-0.5">
                                  {b.customer?.phone} &middot; {b.bookingCode}
                                </p>
                              </div>
                              <span className="px-2 py-0.5 rounded bg-green-950/60 border border-green-800 text-green-400 font-mono text-[10px] uppercase">
                                Confirmed
                              </span>
                            </div>

                            <div className="grid grid-cols-2 gap-2 text-xs bg-[#111113] p-2.5 rounded border border-zinc-800">
                              <div>
                                <p className="text-[10px] uppercase text-zinc-500">
                                  Slot &amp; Duration
                                </p>
                                <p className="font-mono text-zinc-200 mt-0.5">
                                  {b.preferredTime
                                    ? `${formatShortTime(b.preferredTime)} · `
                                    : ""}
                                  {formatDurationLabel(b.durationMins)}
                                </p>
                              </div>
                              <div>
                                <p className="text-[10px] uppercase text-zinc-500">
                                  Station
                                </p>
                                <select
                                  value={chosenId}
                                  onChange={(e) =>
                                    setBookingConsoleOverrides((prev) => ({
                                      ...prev,
                                      [b.id]: e.target.value,
                                    }))
                                  }
                                  className="mt-0.5 w-full bg-[#09090b] border border-zinc-700 rounded px-2 py-0.5 text-xs font-mono text-zinc-100 focus:outline-none focus:border-red-600"
                                >
                                  <option value={b.consoleId}>
                                    {b.consoleId} (
                                    {consoles.find((c) => c.id === b.consoleId)
                                      ?.status ?? "Assigned"}
                                    )
                                  </option>
                                  {availableConsoles
                                    .filter((c) => c.id !== b.consoleId)
                                    .map((c) => (
                                      <option key={c.id} value={c.id}>
                                        {c.id} (AVAILABLE)
                                      </option>
                                    ))}
                                </select>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <div className="flex items-center gap-1.5">
                                <a
                                  href={buildBookingWhatsAppUrl(b, chosenId)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2.5 py-1.5 rounded bg-zinc-900 hover:border-green-700 border border-zinc-800 text-green-400 text-xs font-medium flex items-center gap-1 transition-colors"
                                  title="Open WhatsApp message"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                  WhatsApp
                                </a>
                                <button
                                  type="button"
                                  onClick={() => void handleCancelBooking(b.id)}
                                  className="px-2.5 py-1.5 rounded bg-zinc-900 hover:border-red-700 border border-zinc-800 text-zinc-400 hover:text-red-400 text-xs font-medium transition-colors"
                                >
                                  Cancel
                                </button>
                              </div>
                              <button
                                type="button"
                                disabled={!canStart || startingBookingId === b.id}
                                onClick={() => void handleStartConfirmedBooking(b)}
                                className="flex-1 py-1.5 px-3 rounded bg-red-600 hover:bg-red-700 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                              >
                                <Play className="w-3.5 h-3.5" />
                                {startingBookingId === b.id
                                  ? "Starting..."
                                  : canStart
                                  ? `Start Timer (${chosenId})`
                                  : `${chosenId} Occupied`}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>
            </div>

            {/* 6-Station Floor Grid */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-zinc-200 flex items-center gap-2">
                  <Tv className="w-4 h-4 text-red-500" />
                  <span>Gaming Stations ({consoles.length} Units)</span>
                </h3>
                <span className="text-xs text-zinc-500">
                  Real-time server countdown
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {consoles.map((c) => {
                  const isPs5 = c.type === "PS5";

                  if (c.status === "MAINTENANCE") {
                    return (
                      <div
                        key={c.id}
                        className="bg-[#0d0d10] border border-zinc-900 rounded-md p-5 flex flex-col justify-between opacity-65"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded border border-zinc-800 bg-zinc-950 text-zinc-400 font-mono font-bold text-xs">
                              {c.id}
                            </span>
                            <span className="text-xs text-zinc-500">
                              {c.name}
                            </span>
                          </div>
                          <span className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-400 text-[10px] font-mono uppercase">
                            Maintenance
                          </span>
                        </div>
                        <div className="my-5 grid grid-cols-2 gap-3 items-stretch">
                          <div className="py-4 px-3 bg-[#09090b] rounded border border-zinc-800/80 flex flex-col items-center justify-center text-center">
                            <Wrench className="w-5 h-5 text-zinc-600 mb-1.5" />
                            <p className="text-xs text-zinc-500">
                              Offline (Managed in Admin)
                            </p>
                          </div>
                          <div className="p-3 bg-[#09090b] rounded border border-zinc-800 flex items-center justify-center">
                            <img
                              src={isPs5 ? "/assets/ps5.png" : "/assets/ps4.png"}
                              alt={c.name}
                              className="h-20 w-auto object-contain"
                            />
                          </div>
                        </div>
                        <div className="text-xs text-zinc-600 font-mono text-right">
                          ₹{c.hourlyRate}/hr
                        </div>
                      </div>
                    );
                  }

                  if (c.status === "AVAILABLE" || !c.activeSession) {
                    return (
                      <div
                        key={c.id}
                        className="bg-[#111113] border border-zinc-800 rounded-md p-5 flex flex-col justify-between"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded border font-mono font-bold text-xs ${isPs5
                                ? "border-red-900/70 bg-red-600/10 text-red-400"
                                : "border-zinc-700 bg-zinc-900 text-zinc-300"
                                }`}
                            >
                              {c.id}
                            </span>
                            <span className="text-xs text-zinc-300 font-medium">
                              {c.name}
                            </span>
                          </div>
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#09090b] border border-green-800 text-green-300 text-[10px] font-mono uppercase">
                            <span className="w-1.5 h-1.5 rounded-full bg-green-400" />
                            Ready
                          </span>
                        </div>
                        <div className="my-5 grid grid-cols-2 gap-3 items-stretch">
                          <div className="py-4 px-3 bg-[#09090b] rounded border border-dashed border-zinc-800 flex flex-col items-center justify-center text-center">
                            <p className="text-xs font-medium text-zinc-400">
                              Station Available
                            </p>
                            <p className="text-[11px] text-zinc-600 mt-1">
                              Scan customer QR to assign
                            </p>
                          </div>
                          <div className="p-3 bg-[#09090b] rounded border border-zinc-800 flex items-center justify-center">
                            <img
                              src={isPs5 ? "/assets/ps5.png" : "/assets/ps4.png"}
                              alt={c.name}
                              className="h-20 w-auto object-contain"
                            />
                          </div>
                        </div>
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-zinc-400 font-mono">
                            ₹{c.hourlyRate}/hr
                          </span>
                          <span className="text-zinc-600 font-mono text-[11px]">
                            IDLE
                          </span>
                        </div>
                      </div>
                    );
                  }

                  const s = c.activeSession;
                  const remainingMs = Math.max(
                    0,
                    new Date(s.endTime).getTime() - adjustedNow
                  );
                  const isWarning = remainingMs <= 5 * 60 * 1000;
                  const pct = Math.max(
                    0,
                    Math.min(
                      100,
                      (remainingMs / (s.durationMins * 60 * 1000)) * 100
                    )
                  );

                  return (
                    <div
                      key={c.id}
                      className={`bg-[#111113] border rounded-md p-5 flex flex-col justify-between transition-colors ${isWarning ? "border-red-500" : "border-red-900/60"
                        }`}
                    >
                      <div>
                        <div className="flex items-center justify-between mb-3">
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded border font-mono font-bold text-xs ${isPs5
                                ? "border-red-900/70 bg-red-600/10 text-red-400"
                                : "border-zinc-700 bg-zinc-900 text-zinc-300"
                                }`}
                            >
                              {c.id}
                            </span>
                            <span className="text-xs font-semibold text-zinc-100 truncate max-w-[140px]">
                              {s.customer?.name ?? "Player"}
                            </span>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-mono uppercase ${isWarning
                              ? "bg-red-600 text-white"
                              : "bg-red-600/15 text-red-400 border border-red-800/60"
                              }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${isWarning ? "bg-white" : "bg-red-600-500"
                                }`}
                            />
                            {isWarning ? "5m Alert" : "In Game"}
                          </span>
                        </div>

                        <div className="my-2 grid grid-cols-2 gap-3 items-stretch">
                          <div className="bg-[#09090b] rounded p-3 border border-zinc-800 text-center flex flex-col justify-center">
                            <div
                              className={`text-xl sm:text-2xl font-bold font-mono tabular-nums ${isWarning ? "text-red-500" : "text-zinc-100"
                                }`}
                            >
                              {formatCountdown(remainingMs)}
                            </div>
                            <div className="w-full h-1 bg-zinc-800 rounded-sm overflow-hidden mt-2">
                              <div
                                className="h-full bg-red-600 transition-all duration-500"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <div className="flex items-center justify-between text-[10px] text-zinc-500 mt-2 font-mono">
                              <span>{formatShortTime(s.checkInTime)}</span>
                              <span>{formatShortTime(s.endTime)}</span>
                            </div>
                          </div>
                          <div className="p-3 bg-[#09090b] rounded border border-zinc-800 flex items-center justify-center">
                            <img
                              src={isPs5 ? "/assets/ps5.png" : "/assets/ps4.png"}
                              alt={c.name}
                              className="h-20 w-auto object-contain"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="mt-3 pt-3 border-t border-zinc-800/80 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleExtend(s.id, 30)}
                            className="px-2.5 py-1 rounded bg-zinc-900 hover:border-zinc-600 border border-zinc-800 text-zinc-200 font-mono text-xs transition-colors"
                          >
                            +30m
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleExtend(s.id, 60)}
                            className="px-2.5 py-1 rounded bg-zinc-900 hover:border-zinc-600 border border-zinc-800 text-zinc-200 font-mono text-xs transition-colors"
                          >
                            +1h
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleEndSession(s.id)}
                          className="px-3 py-1 rounded bg-red-600/15 hover:bg-red-600 text-red-400 hover:text-white border border-red-800/60 font-medium text-xs transition-colors"
                        >
                          End Session
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </main>

      {pendingScan && (
        <AssignSessionModal
          customer={pendingScan.customer}
          markedCheckInTime={pendingScan.markedCheckInTime}
          consoles={consoles}
          onClose={() => setPendingScan(null)}
          onConfirm={handleConfirmSession}
        />
      )}

      {showNewCustModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#111113] border border-zinc-800 rounded-md max-w-sm w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <h3 className="font-semibold text-sm text-zinc-100">
                Register Walk-In Player
              </h3>
              <button
                onClick={() => setShowNewCustModal(false)}
                className="text-zinc-500 hover:text-zinc-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateWalkIn} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={newCustName}
                  onChange={(e) => setNewCustName(e.target.value)}
                  placeholder="Rohan Verma"
                  className="w-full bg-[#09090b] border border-zinc-800 rounded-md px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-red-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Phone Number
                </label>
                <input
                  type="text"
                  required
                  value={newCustPhone}
                  onChange={(e) => setNewCustPhone(e.target.value)}
                  placeholder="9876500112"
                  className="w-full bg-[#09090b] border border-zinc-800 rounded-md px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-red-600"
                />
              </div>
              <p className="text-[11px] text-zinc-500">
                Default password:{" "}
                <span className="font-mono text-zinc-300">player123</span>
              </p>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowNewCustModal(false)}
                  className="flex-1 py-2 rounded-md bg-zinc-900 border border-zinc-800 text-zinc-300 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 rounded-md bg-red-600 hover:bg-red-600-700 text-white text-xs font-semibold"
                >
                  Create &amp; Check-In
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
