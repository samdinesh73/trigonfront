"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Clock,
  Check,
  CalendarClock,
  QrCode,
  Wrench,
  X,
  ArrowRight,
  LogOut,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import {
  apiRequest,
  getApiBase,
  type CustomerProfile,
  type PreBookingRecord,
  type PublicConsoleRecord,
} from "@/lib/api";
import {
  formatCountdown,
  formatDurationLabel,
  formatShortTime,
} from "@/lib/format";

const CUSTOMER_TOKEN_KEY = "nexusplay_customer_token";

interface LoungeStatusResponse {
  serverTime: string;
  rates: { PS5: number; PS4: number };
  consoles: PublicConsoleRecord[];
}

const DURATION_PRESETS = [
  { label: "30 Mins", mins: 30 },
  { label: "1 Hour", mins: 60 },
  { label: "2 Hours", mins: 120 },
  { label: "3 Hours", mins: 180 },
];

export default function CustomerLandingPage() {
  const [consoles, setConsoles] = useState<PublicConsoleRecord[]>([]);
  const [rates, setRates] = useState({ PS5: 150, PS4: 100 });
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [loadingFloor, setLoadingFloor] = useState(true);
  const [floorError, setFloorError] = useState<string | null>(null);

  // Customer session state
  const [customerToken, setCustomerToken] = useState<string | null>(null);
  const [customer, setCustomer] = useState<CustomerProfile | null>(null);
  const [myBookings, setMyBookings] = useState<PreBookingRecord[]>([]);

  // Pre-booking form state
  const [selectedConsoleId, setSelectedConsoleId] = useState<string>("PS5-01");
  const [durationMins, setDurationMins] = useState<number>(60);
  const [preferredTime, setPreferredTime] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [accountMode, setAccountMode] = useState<"new" | "existing">("new");
  const [custName, setCustName] = useState("");
  const [custPhone, setCustPhone] = useState("");
  const [custPassword, setCustPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [createdBooking, setCreatedBooking] =
    useState<PreBookingRecord | null>(null);

  const loadLoungeStatus = useCallback(async () => {
    try {
      const data = await apiRequest<LoungeStatusResponse>(
        "/public/lounge-status"
      );
      setFloorError(null);
      const serverMs = new Date(data.serverTime).getTime();
      setClockOffsetMs(serverMs - Date.now());
      setConsoles(data.consoles);
      setRates(data.rates);
      setSelectedConsoleId((prev) => {
        if (data.consoles.some((c) => c.id === prev)) return prev;
        const firstAvail = data.consoles.find((c) => c.status !== "MAINTENANCE");
        return firstAvail?.id ?? prev;
      });
    } catch (err) {
      setFloorError(
        err instanceof Error
          ? `${err.message} (${getApiBase()}/public/lounge-status)`
          : "Unable to reach backend server."
      );
    } finally {
      setLoadingFloor(false);
    }
  }, []);

  const loadCustomerContext = useCallback(async (token: string) => {
    try {
      const [meRes, bookingsRes] = await Promise.all([
        apiRequest<{ kind: string; customer?: CustomerProfile }>(
          "/auth/me",
          {},
          token
        ),
        apiRequest<{ bookings: PreBookingRecord[] }>(
          "/bookings/my",
          {},
          token
        ),
      ]);
      if (meRes.kind === "CUSTOMER" && meRes.customer) {
        setCustomer(meRes.customer);
        setMyBookings(bookingsRes.bookings);
      } else {
        localStorage.removeItem(CUSTOMER_TOKEN_KEY);
        setCustomerToken(null);
      }
    } catch {
      localStorage.removeItem(CUSTOMER_TOKEN_KEY);
      setCustomerToken(null);
      setCustomer(null);
      setMyBookings([]);
    }
  }, []);

  useEffect(() => {
    void loadLoungeStatus();
    const saved = localStorage.getItem(CUSTOMER_TOKEN_KEY);
    if (saved) {
      setCustomerToken(saved);
      void loadCustomerContext(saved);
    }
  }, [loadLoungeStatus, loadCustomerContext]);

  // Public SSE stream for real-time station availability
  useEffect(() => {
    const es = new EventSource(`${getApiBase()}/public/events`);
    const refresh = () => {
      void loadLoungeStatus();
    };
    es.addEventListener("session_started", refresh);
    es.addEventListener("session_updated", refresh);
    es.addEventListener("session_ended", refresh);
    es.addEventListener("session_expired", refresh);
    es.addEventListener("console_updated", refresh);
    es.addEventListener("rates_updated", refresh);
    es.addEventListener("booking_created", refresh);
    es.addEventListener("booking_confirmed", refresh);
    es.addEventListener("booking_started", refresh);
    es.addEventListener("booking_cancelled", refresh);

    const poll = setInterval(refresh, 15000);
    return () => {
      es.close();
      clearInterval(poll);
    };
  }, [loadLoungeStatus]);

  // Authenticated Customer SSE for booking confirmation & timer start updates
  useEffect(() => {
    if (!customerToken) return;
    const es = new EventSource(
      `${getApiBase()}/events?token=${encodeURIComponent(customerToken)}`
    );
    const refreshCustomer = () => {
      void loadCustomerContext(customerToken);
    };
    es.addEventListener("booking_created", refreshCustomer);
    es.addEventListener("booking_confirmed", refreshCustomer);
    es.addEventListener("booking_started", refreshCustomer);
    es.addEventListener("booking_cancelled", refreshCustomer);
    es.addEventListener("session_started", refreshCustomer);
    es.addEventListener("session_ended", refreshCustomer);

    return () => es.close();
  }, [customerToken, loadCustomerContext]);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const adjustedNow = nowMs + clockOffsetMs;

  const selectedConsole = consoles.find((c) => c.id === selectedConsoleId);
  const estimatedPrice = selectedConsole
    ? Math.round((durationMins / 60) * selectedConsole.hourlyRate)
    : 0;

  const ps5Total = consoles.filter((c) => c.type === "PS5").length;
  const ps4Total = consoles.filter((c) => c.type === "PS4").length;
  const ps5Free = consoles.filter(
    (c) => c.type === "PS5" && c.status === "AVAILABLE"
  ).length;
  const ps4Free = consoles.filter(
    (c) => c.type === "PS4" && c.status === "AVAILABLE"
  ).length;

  const handleSelectForBooking = (consoleId: string) => {
    setSelectedConsoleId(consoleId);
    setCreatedBooking(null);
    setFormError(null);
    const el = document.getElementById("prebook-panel");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const handleSubmitBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);

    try {
      const payload: Record<string, unknown> = {
        consoleId: selectedConsoleId,
        durationMins,
        notes: notes.trim() || undefined,
      };

      if (preferredTime) {
        const [hrs, mins] = preferredTime.split(":").map(Number);
        if (Number.isFinite(hrs) && Number.isFinite(mins)) {
          const dt = new Date();
          dt.setHours(hrs, mins, 0, 0);
          payload.preferredTime = dt.toISOString();
        }
      }

      if (!customerToken) {
        if (accountMode === "new") {
          payload.name = custName;
        }
        payload.phone = custPhone;
        payload.password = custPassword;
      }

      const res = await apiRequest<{
        booking: PreBookingRecord;
        token?: string;
        customer: CustomerProfile;
      }>(
        "/bookings",
        {
          method: "POST",
          body: JSON.stringify(payload),
        },
        customerToken
      );

      if (res.token) {
        localStorage.setItem(CUSTOMER_TOKEN_KEY, res.token);
        setCustomerToken(res.token);
        await loadCustomerContext(res.token);
      } else if (customerToken) {
        await loadCustomerContext(customerToken);
      }

      setCreatedBooking(res.booking);
      setNotes("");
      setPreferredTime("");
      await loadLoungeStatus();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Could not submit pre-booking."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelBooking = async (bookingId: number) => {
    if (!customerToken) return;
    try {
      await apiRequest(
        `/bookings/${bookingId}/cancel`,
        { method: "POST" },
        customerToken
      );
      await loadCustomerContext(customerToken);
      await loadLoungeStatus();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Failed to cancel booking."
      );
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Customer Hero & Live Availability Summary */}
        <section className="bg-[#111113] border border-zinc-800 rounded-md p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="max-w-xl">
            <p className="text-[11px] font-mono uppercase tracking-widest text-red-500 mb-2">
              Live Station Availability &amp; Pre-Booking
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-zinc-100 tracking-tight">
              Check Free Consoles &amp; Reserve Your Slot
            </h2>
            <p className="text-xs sm:text-sm text-zinc-400 mt-2 leading-relaxed">
              See which PlayStation 5 and PlayStation 4 stations are free right now or when active sessions finish. Pre-book your slot and your timer begins once the attendant confirms at the counter.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 shrink-0">
            <div className="bg-[#09090b] border border-zinc-800 rounded-md p-3.5 min-w-[125px]">
              <p className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                PS5 Free Now
              </p>
              <p className="text-xl font-bold font-mono text-zinc-100 tabular-nums mt-1">
                {ps5Free} / {ps5Total}
              </p>
              <p className="text-[11px] font-mono text-red-400 mt-0.5">
                ₹{rates.PS5}/hr
              </p>
            </div>
            <div className="bg-[#09090b] border border-zinc-800 rounded-md p-3.5 min-w-[125px]">
              <p className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                PS4 Free Now
              </p>
              <p className="text-xl font-bold font-mono text-zinc-100 tabular-nums mt-1">
                {ps4Free} / {ps4Total}
              </p>
              <p className="text-[11px] font-mono text-zinc-400 mt-0.5">
                ₹{rates.PS4}/hr
              </p>
            </div>
            <Link
              href="/customer"
              className="col-span-2 sm:col-span-1 bg-red-600 hover:bg-red-700 rounded-md p-3.5 flex flex-col justify-between text-white transition-colors"
            >
              <QrCode className="w-4 h-4" />
              <div className="mt-2">
                <p className="text-xs font-bold">Player Pass</p>
                <p className="text-[11px] text-red-100 flex items-center gap-1 mt-0.5">
                  View QR <ArrowRight className="w-3 h-3" />
                </p>
              </div>
            </Link>
          </div>
        </section>

        {/* Main 2-Column Layout: Live Stations + Pre-Book Form */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Live 6-Console Status Cards */}
          <section className="lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
                <Clock className="w-4 h-4 text-red-500" />
                <span>Live Console Floor ({consoles.length} Stations)</span>
              </h3>
              <span className="text-[11px] font-mono text-zinc-500">
                Auto-updating
              </span>
            </div>

            {floorError && (
              <div className="p-3.5 rounded-md bg-red-950/60 border border-red-800 text-xs text-red-300 font-mono">
                {floorError}
              </div>
            )}

            {loadingFloor ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-44 bg-[#111113] border border-zinc-800 rounded-md animate-pulse"
                  />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {consoles.map((c) => {
                  const isPs5 = c.type === "PS5";
                  const isSelected = c.id === selectedConsoleId;
                  const isMaint = c.status === "MAINTENANCE";
                  const isOccupied =
                    c.status === "OCCUPIED" && Boolean(c.activeUntil);
                  const remainingMs = isOccupied
                    ? Math.max(
                      0,
                      new Date(c.activeUntil!).getTime() - adjustedNow
                    )
                    : 0;

                  return (
                    <div
                      key={c.id}
                      className={`bg-[#111113] border rounded-md p-4 flex flex-col justify-between transition-colors ${isSelected
                          ? "border-red-600"
                          : isMaint
                            ? "border-zinc-900 opacity-60"
                            : "border-zinc-800"
                        }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded border font-mono font-bold text-xs ${isPs5
                                ? "border-red-900/70 bg-red-600/10 text-red-400"
                                : "border-zinc-700 bg-zinc-900 text-zinc-300"
                              }`}
                          >
                            {c.id}
                          </span>
                          <span className="text-xs font-medium text-zinc-200">
                            {c.name}
                          </span>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase ${isMaint
                              ? "bg-zinc-900 text-zinc-500 border border-zinc-800"
                              : isOccupied
                                ? "bg-red-600/15 text-red-400 border border-red-800/60"
                                : "bg-[#09090b] text-zinc-200 border border-zinc-700"
                            }`}
                        >
                          {isMaint
                            ? "Offline"
                            : isOccupied
                              ? "In Use"
                              : "Free Now"}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 items-stretch mb-3">
                        <div className="p-3 bg-[#09090b] border border-zinc-800 rounded flex flex-col justify-center">
                          {isMaint ? (
                            <>
                              <Wrench className="w-4 h-4 text-zinc-600 mb-1" />
                              <p className="text-[11px] text-zinc-500">
                                Maintenance
                              </p>
                            </>
                          ) : isOccupied ? (
                            <>
                              <p className="text-[10px] uppercase tracking-wider text-zinc-500">
                                Free In
                              </p>
                              <p className="text-lg font-bold font-mono text-red-400 tabular-nums mt-0.5">
                                {formatCountdown(remainingMs)}
                              </p>
                              <p className="text-[10px] font-mono text-zinc-400 mt-0.5">
                                Free at {formatShortTime(c.activeUntil!)}
                              </p>
                            </>
                          ) : (
                            <>
                              <p className="text-[10px] uppercase tracking-wider text-zinc-500">
                                Availability
                              </p>
                              <p className="text-sm font-semibold text-zinc-100 mt-0.5">
                                Ready Now
                              </p>
                              <p className="text-[11px] font-mono text-zinc-400 mt-0.5">
                                ₹{c.hourlyRate}/hr
                              </p>
                            </>
                          )}
                        </div>

                        <div className="p-2.5 bg-[#09090b] border border-zinc-800 rounded flex items-center justify-center">
                          <img
                            src={isPs5 ? "/assets/ps5.png" : "/assets/ps4.png"}
                            alt={c.name}
                            className="h-16 w-auto object-contain"
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-800/80">
                        <div className="text-[11px] font-mono text-zinc-500">
                          ₹{c.hourlyRate}/hr
                          {c.pendingBookingsCount > 0 && (
                            <span className="ml-2 text-red-400">
                              &middot; {c.pendingBookingsCount} booked
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={isMaint}
                          onClick={() => handleSelectForBooking(c.id)}
                          className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${isSelected
                              ? "bg-red-600 text-white"
                              : "bg-zinc-900 hover:border-red-700 border border-zinc-700 text-zinc-200"
                            }`}
                        >
                          {isOccupied ? "Pre-Book Next" : "Book Station"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Right: Pre-Booking Form & Customer Bookings */}
          <section id="prebook-panel" className="lg:col-span-5 space-y-5">
            <div className="bg-[#111113] border border-zinc-800 rounded-md p-6">
              <div className="flex items-center justify-between pb-3 mb-4 border-b border-zinc-800">
                <div>
                  <h3 className="text-sm font-bold text-zinc-100 flex items-center gap-2">
                    <CalendarClock className="w-4 h-4 text-red-500" />
                    <span>Pre-Book a Station</span>
                  </h3>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Sent directly to the attendant counter. Timer starts upon confirmation.
                  </p>
                </div>
              </div>

              {createdBooking && (
                <div className="mb-4 p-4 rounded-md bg-[#09090b] border border-red-700 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-zinc-100 flex items-center gap-1.5">
                      <Check className="w-4 h-4 text-red-500" />
                      Booking Sent to Counter
                    </span>
                    <span className="font-mono text-xs text-red-400 font-semibold">
                      {createdBooking.bookingCode}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400">
                    Station <strong className="text-zinc-200">{createdBooking.consoleId}</strong> &middot;{" "}
                    {formatDurationLabel(createdBooking.durationMins)} &middot;{" "}
                    <span className="font-mono text-zinc-200">
                      ₹{createdBooking.estimatedPrice}
                    </span>
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    Your timer will begin when the attendant confirms your arrival.
                  </p>
                  <Link
                    href="/customer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-red-400 hover:text-red-300 pt-1"
                  >
                    Open Player Pass &amp; QR <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              )}

              {formError && (
                <div className="mb-4 p-3 rounded-md bg-red-950/50 border border-red-800 text-xs text-red-300">
                  {formError}
                </div>
              )}

              <form onSubmit={handleSubmitBooking} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    1. Select Station
                  </label>
                  <select
                    value={selectedConsoleId}
                    onChange={(e) => setSelectedConsoleId(e.target.value)}
                    className="w-full bg-[#09090b] border border-zinc-800 rounded-md px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-red-600 font-mono"
                  >
                    {consoles
                      .filter((c) => c.status !== "MAINTENANCE")
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.id} — {c.name} (₹{c.hourlyRate}/hr) [
                          {c.status === "AVAILABLE"
                            ? "Free Now"
                            : c.activeUntil
                              ? `Free at ${formatShortTime(c.activeUntil)}`
                              : "Occupied"}
                          ]
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    2. Playtime Duration
                  </label>
                  <div className="grid grid-cols-4 gap-2 mb-2">
                    {DURATION_PRESETS.map((p) => (
                      <button
                        key={p.mins}
                        type="button"
                        onClick={() => setDurationMins(p.mins)}
                        className={`py-2 rounded-md border text-xs font-medium transition-colors ${durationMins === p.mins
                            ? "border-red-600 bg-red-600/15 text-red-300 font-semibold"
                            : "border-zinc-800 bg-[#09090b] text-zinc-300 hover:border-zinc-700"
                          }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-zinc-400">Custom:</span>
                    <input
                      type="number"
                      min={15}
                      max={480}
                      step={15}
                      value={durationMins}
                      onChange={(e) =>
                        setDurationMins(Number(e.target.value) || 60)
                      }
                      className="w-24 bg-[#09090b] border border-zinc-800 rounded-md px-2.5 py-1.5 text-xs font-mono text-zinc-100 focus:outline-none focus:border-red-600"
                    />
                    <span className="text-xs text-zinc-500">minutes</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1">
                      Arrival Time (Optional)
                    </label>
                    <input
                      type="time"
                      value={preferredTime}
                      onChange={(e) => setPreferredTime(e.target.value)}
                      className="w-full bg-[#09090b] border border-zinc-800 rounded-md px-3 py-2 text-xs text-zinc-100 font-mono focus:outline-none focus:border-red-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1">
                      Notes (Optional)
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="2 controllers, FIFA..."
                      className="w-full bg-[#09090b] border border-zinc-800 rounded-md px-3 py-2 text-xs text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-red-600"
                    />
                  </div>
                </div>

                {customer ? (
                  <div className="p-3 bg-[#09090b] border border-zinc-800 rounded-md flex items-center justify-between">
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-zinc-500">
                        Booking As
                      </p>
                      <p className="text-xs font-semibold text-zinc-100">
                        {customer.name}{" "}
                        <span className="font-mono text-red-400">
                          ({customer.customerCode})
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        localStorage.removeItem(CUSTOMER_TOKEN_KEY);
                        setCustomerToken(null);
                        setCustomer(null);
                        setMyBookings([]);
                      }}
                      className="text-xs text-zinc-400 hover:text-red-400 flex items-center gap-1"
                    >
                      <LogOut className="w-3.5 h-3.5" /> Switch
                    </button>
                  </div>
                ) : (
                  <div className="p-3.5 bg-[#09090b] border border-zinc-800 rounded-md space-y-3">
                    <div className="grid grid-cols-2 bg-[#111113] p-1 rounded border border-zinc-800">
                      <button
                        type="button"
                        onClick={() => setAccountMode("new")}
                        className={`py-1 rounded text-[11px] font-semibold transition-colors ${accountMode === "new"
                            ? "bg-red-600 text-white"
                            : "text-zinc-400"
                          }`}
                      >
                        New Player
                      </button>
                      <button
                        type="button"
                        onClick={() => setAccountMode("existing")}
                        className={`py-1 rounded text-[11px] font-semibold transition-colors ${accountMode === "existing"
                            ? "bg-red-600 text-white"
                            : "text-zinc-400"
                          }`}
                      >
                        Existing Player
                      </button>
                    </div>

                    {accountMode === "new" && (
                      <div>
                        <label className="block text-[11px] font-medium text-zinc-300 mb-1">
                          Full Name
                        </label>
                        <input
                          type="text"
                          required
                          value={custName}
                          onChange={(e) => setCustName(e.target.value)}
                          placeholder="Your name"
                          className="w-full bg-[#111113] border border-zinc-800 rounded px-3 py-2 text-xs text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-red-600"
                        />
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-medium text-zinc-300 mb-1">
                          {accountMode === "new"
                            ? "Phone Number"
                            : "Phone or Player ID"}
                        </label>
                        <input
                          type="text"
                          required
                          value={custPhone}
                          onChange={(e) => setCustPhone(e.target.value)}
                          placeholder="9876543210"
                          className="w-full bg-[#111113] border border-zinc-800 rounded px-3 py-2 text-xs text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-red-600"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-zinc-300 mb-1">
                          Password
                        </label>
                        <input
                          type="password"
                          required
                          minLength={4}
                          value={custPassword}
                          onChange={(e) => setCustPassword(e.target.value)}
                          placeholder="Min 4 chars"
                          className="w-full bg-[#111113] border border-zinc-800 rounded px-3 py-2 text-xs text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-red-600"
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div className="bg-[#09090b] border border-zinc-800 rounded-md p-3 flex items-center justify-between">
                  <span className="text-xs text-zinc-400">Estimated Fee</span>
                  <span className="text-base font-bold font-mono text-zinc-100 tabular-nums">
                    ₹{estimatedPrice}
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={submitting || !selectedConsoleId}
                  className="w-full py-2.5 rounded-md bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-semibold text-xs tracking-wide transition-colors"
                >
                  {submitting ? "Sending Booking..." : "Submit Pre-Booking"}
                </button>
              </form>
            </div>

            {/* Logged-in Customer's Pre-Bookings */}
            {customer && myBookings.length > 0 && (
              <div className="bg-[#111113] border border-zinc-800 rounded-md p-5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-3">
                  My Pre-Bookings
                </h3>
                <div className="space-y-2.5">
                  {myBookings.slice(0, 5).map((b) => (
                    <div
                      key={b.id}
                      className="p-3 bg-[#09090b] border border-zinc-800 rounded-md flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-zinc-100">
                            {b.consoleId}
                          </span>
                          <span className="font-mono text-[11px] text-zinc-500">
                            {b.bookingCode}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-mono uppercase ${b.status === "PENDING"
                                ? "bg-red-600/15 text-red-400 border border-red-800/60"
                                : b.status === "CONFIRMED"
                                  ? "bg-green-950/60 text-green-400 border border-green-800"
                                  : b.status === "STARTED"
                                    ? "bg-zinc-900 text-zinc-200 border border-zinc-700"
                                    : "bg-zinc-950 text-zinc-500 border border-zinc-900"
                              }`}
                          >
                            {b.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-400 mt-1">
                          {formatDurationLabel(b.durationMins)} &middot; ₹
                          {b.estimatedPrice}
                          {b.preferredTime
                            ? ` · Slot ${formatShortTime(b.preferredTime)}`
                            : ""}
                          {b.status === "CONFIRMED"
                            ? " · Confirmed (Timer starts when you arrive)"
                            : b.status === "STARTED" && b.session?.checkInTime
                              ? ` · Started at ${formatShortTime(b.session.checkInTime)}`
                              : ""}
                        </p>
                      </div>

                      {(b.status === "PENDING" || b.status === "CONFIRMED") && (
                        <button
                          type="button"
                          onClick={() => void handleCancelBooking(b.id)}
                          className="p-1.5 rounded bg-zinc-900 hover:border-red-700 border border-zinc-800 text-zinc-400 hover:text-red-400"
                          title="Cancel Pre-Booking"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
