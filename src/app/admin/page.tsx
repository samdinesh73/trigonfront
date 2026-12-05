"use client";

import React, { useCallback, useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  ShieldCheck,
  Download,
  UserPlus,
  LogOut,
  X,
  Bell,
  Plus,
  Trash2,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import {
  apiRequest,
  getApiBase,
  type ConsoleRecord,
  type CustomerProfile,
  type SessionRecord,
  type StaffProfile,
} from "@/lib/api";
import { formatDurationLabel, formatShortTime } from "@/lib/format";

const STAFF_TOKEN_KEY = "nexusplay_staff_token";

interface AdminOverviewResponse {
  kpis: {
    totalRevenue: number;
    todayRevenue: number;
    ps5Revenue: number;
    ps4Revenue: number;
    totalSessions: number;
    activePlayers: number;
    totalCustomers: number;
    totalConsoles: number;
  };
  rates: { PS5: number; PS4: number };
  warningMinutes: number;
  consoles: ConsoleRecord[];
  sessions: SessionRecord[];
}

interface CustomerRow extends CustomerProfile {
  _count?: { sessions: number };
}

export default function AdminPanelPage() {
  const [token, setToken] = useState<string | null>(null);
  const [staff, setStaff] = useState<StaffProfile | null>(null);

  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("admin123");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginLoading, setLoginLoading] = useState(false);

  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [ps5RateInput, setPs5RateInput] = useState<number>(150);
  const [ps4RateInput, setPs4RateInput] = useState<number>(100);
  const [warningMinsInput, setWarningMinsInput] = useState<number>(5);
  const [customerSearch, setCustomerSearch] = useState("");
  const [logFilter, setLogFilter] = useState("all");

  const [showNewCustModal, setShowNewCustModal] = useState(false);
  const [newCustName, setNewCustName] = useState("");
  const [newCustPhone, setNewCustPhone] = useState("");
  const [newCustPass, setNewCustPass] = useState("player123");
  const [showAddConsoleModal, setShowAddConsoleModal] = useState(false);
  const [newConsoleType, setNewConsoleType] = useState<"PS5" | "PS4">("PS5");
  const [newConsoleId, setNewConsoleId] = useState("");
  const [newConsoleName, setNewConsoleName] = useState("");
  const [newConsoleRate, setNewConsoleRate] = useState<number>(150);
  const [addingConsole, setAddingConsole] = useState(false);
  const [qrPreviewCustomer, setQrPreviewCustomer] =
    useState<CustomerProfile | null>(null);
  const [toast, setToast] = useState<{ title: string; body: string } | null>(
    null
  );

  const showToast = useCallback((title: string, body: string) => {
    setToast({ title, body });
    setTimeout(() => {
      setToast((prev) => (prev?.title === title ? null : prev));
    }, 4500);
  }, []);

  const loadAdminData = useCallback(
    async (authToken: string, filter = logFilter) => {
      try {
        const [ov, custRes] = await Promise.all([
          apiRequest<AdminOverviewResponse>(
            `/admin/overview?filter=${encodeURIComponent(filter)}`,
            {},
            authToken
          ),
          apiRequest<{ customers: CustomerRow[] }>(
            "/customers",
            {},
            authToken
          ),
        ]);
        setOverview(ov);
        setCustomers(custRes.customers);
        setPs5RateInput(ov.rates.PS5);
        setPs4RateInput(ov.rates.PS4);
        setWarningMinsInput(ov.warningMinutes);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        if (msg.includes("Authentication") || msg.includes("Access denied")) {
          setStaff(null);
        }
      }
    },
    [logFilter]
  );

  useEffect(() => {
    const saved = localStorage.getItem(STAFF_TOKEN_KEY);
    if (!saved) return;

    apiRequest<{ kind: string; staff?: StaffProfile }>("/auth/me", {}, saved)
      .then((res) => {
        if (res.kind === "STAFF" && res.staff?.role === "ADMIN") {
          setToken(saved);
          setStaff(res.staff);
          void loadAdminData(saved);
        }
      })
      .catch(() => { });
  }, [loadAdminData]);

  useEffect(() => {
    if (!token || staff?.role !== "ADMIN") return;
    const es = new EventSource(
      `${getApiBase()}/events?token=${encodeURIComponent(token)}`
    );
    const refresh = () => {
      void loadAdminData(token, logFilter);
    };
    es.addEventListener("session_started", refresh);
    es.addEventListener("session_updated", refresh);
    es.addEventListener("session_ended", refresh);
    es.addEventListener("session_expired", refresh);
    es.addEventListener("console_updated", refresh);
    es.addEventListener("rates_updated", refresh);

    return () => es.close();
  }, [token, staff, logFilter, loadAdminData]);

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoginLoading(true);
    try {
      const res = await apiRequest<{ token: string; staff: StaffProfile }>(
        "/auth/staff/login",
        {
          method: "POST",
          body: JSON.stringify({ username, password }),
        }
      );
      if (res.staff.role !== "ADMIN") {
        setLoginError("Admin credentials required.");
        return;
      }
      localStorage.setItem(STAFF_TOKEN_KEY, res.token);
      setToken(res.token);
      setStaff(res.staff);
      await loadAdminData(res.token);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoginLoading(false);
    }
  };

  const handleSaveRates = async () => {
    if (!token) return;
    try {
      await apiRequest(
        "/consoles/rates",
        {
          method: "PUT",
          body: JSON.stringify({
            ps5Rate: ps5RateInput,
            ps4Rate: ps4RateInput,
            warningMinutes: warningMinsInput,
          }),
        },
        token
      );
      showToast(
        "Settings Saved",
        `PS5: ₹${ps5RateInput}/hr, PS4: ₹${ps4RateInput}/hr, Alert: ${warningMinsInput}m.`
      );
      await loadAdminData(token);
    } catch (err) {
      showToast(
        "Update Failed",
        err instanceof Error ? err.message : "Error"
      );
    }
  };

  const handleToggleMaintenance = async (consoleId: string) => {
    if (!token) return;
    try {
      const res = await apiRequest<{ console: ConsoleRecord }>(
        `/consoles/${consoleId}/maintenance`,
        { method: "PATCH" },
        token
      );
      showToast(
        "Station Updated",
        `${res.console.id} is now ${res.console.status}.`
      );
      await loadAdminData(token);
    } catch (err) {
      showToast(
        "Cannot Toggle",
        err instanceof Error ? err.message : "Error"
      );
    }
  };

  const openAddConsoleModal = (defaultType: "PS5" | "PS4" = "PS5") => {
    const existing = overview?.consoles ?? [];
    const existingIds = new Set(existing.map((c) => c.id));
    let n = existing.filter((c) => c.type === defaultType).length + 1;
    while (existingIds.has(`${defaultType}-${String(n).padStart(2, "0")}`)) {
      n += 1;
    }
    const suggestedId = `${defaultType}-${String(n).padStart(2, "0")}`;
    setNewConsoleType(defaultType);
    setNewConsoleId(suggestedId);
    setNewConsoleName(`${defaultType} Station ${String(n).padStart(2, "0")}`);
    setNewConsoleRate(
      defaultType === "PS5" ? ps5RateInput : ps4RateInput
    );
    setShowAddConsoleModal(true);
  };

  const handleAddConsole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setAddingConsole(true);
    try {
      const res = await apiRequest<{ console: ConsoleRecord }>(
        "/consoles",
        {
          method: "POST",
          body: JSON.stringify({
            id: newConsoleId.trim(),
            name: newConsoleName.trim(),
            type: newConsoleType,
            hourlyRate: newConsoleRate,
          }),
        },
        token
      );
      setShowAddConsoleModal(false);
      showToast(
        "Station Added",
        `${res.console.id} (${res.console.name}) added to floor.`
      );
      await loadAdminData(token);
    } catch (err) {
      showToast(
        "Could Not Add Station",
        err instanceof Error ? err.message : "Error"
      );
    } finally {
      setAddingConsole(false);
    }
  };

  const handleRemoveConsole = async (consoleId: string) => {
    if (!token) return;
    if (
      typeof window !== "undefined" &&
      !window.confirm(`Remove station ${consoleId} from active floor?`)
    ) {
      return;
    }
    try {
      await apiRequest(
        `/consoles/${encodeURIComponent(consoleId)}`,
        { method: "DELETE" },
        token
      );
      showToast("Station Removed", `${consoleId} removed from active fleet.`);
      await loadAdminData(token);
    } catch (err) {
      showToast(
        "Cannot Remove Station",
        err instanceof Error ? err.message : "Error"
      );
    }
  };

  const handleExportCsv = async () => {
    if (!token) return;
    try {
      const res = await fetch(`${getApiBase()}/admin/export-csv`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `trigon_sessions_${new Date()
        .toISOString()
        .slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      showToast("CSV Exported", "Complete session report downloaded.");
    } catch (err) {
      showToast(
        "Export Error",
        err instanceof Error ? err.message : "Failed"
      );
    }
  };

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    try {
      const res = await apiRequest<{ customer: CustomerProfile }>(
        "/customers",
        {
          method: "POST",
          body: JSON.stringify({
            name: newCustName,
            phone: newCustPhone,
            password: newCustPass,
          }),
        },
        token
      );
      setShowNewCustModal(false);
      setNewCustName("");
      setNewCustPhone("");
      showToast(
        "Player Created",
        `${res.customer.name} (${res.customer.customerCode}) added.`
      );
      await loadAdminData(token);
    } catch (err) {
      showToast(
        "Error",
        err instanceof Error ? err.message : "Failed to add player"
      );
    }
  };

  const filteredCustomers = customers.filter((c) => {
    const q = customerSearch.toLowerCase();
    return (
      c.name.toLowerCase().includes(q) ||
      c.customerCode.toLowerCase().includes(q) ||
      c.phone.includes(q)
    );
  });

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar activeCount={overview?.kpis.activePlayers} />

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
        {!token || staff?.role !== "ADMIN" ? (
          <div className="max-w-md mx-auto bg-[#111113] border border-zinc-800 rounded-md p-6 sm:p-8 mt-6">
            <div className="mb-6">
              <div className="w-10 h-10 rounded-md bg-zinc-950 border border-red-800/70 flex items-center justify-center mb-3">
                <ShieldCheck className="w-5 h-5 text-red-500" />
              </div>
              <h2 className="text-lg font-bold text-zinc-100">
                Admin Control Panel
              </h2>
              <p className="text-xs text-zinc-400 mt-1">
                Owner access only. Manage pricing, hardware, players, and session logs.
              </p>
            </div>

            {loginError && (
              <div className="mb-4 p-3 rounded-md bg-red-600-950/50 border border-red-800 text-xs text-red-300">
                {loginError}
              </div>
            )}

            <form onSubmit={handleAdminLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Admin Username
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
                  Admin Password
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
                {loginLoading ? "Authenticating..." : "Sign In as Admin"}
              </button>
              <p className="text-[11px] text-zinc-500 text-center font-mono">
                Default: admin / admin123
              </p>
            </form>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#111113] border border-zinc-800 rounded-md p-5">
              <div>
                <h2 className="text-base font-bold text-zinc-100 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-red-500" />
                  <span>Lounge Administration</span>
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Configure PS5/PS4 pricing, console availability, customers, and session audits.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleExportCsv()}
                  className="px-3.5 py-2 rounded-md bg-zinc-900 hover:border-zinc-600 border border-zinc-700 text-zinc-100 font-medium text-xs transition-colors flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 text-red-500" /> Export CSV
                </button>
                <button
                  type="button"
                  onClick={() => setShowNewCustModal(true)}
                  className="px-3.5 py-2 rounded-md bg-red-600 hover:bg-red-600-700 text-white font-semibold text-xs transition-colors flex items-center gap-1.5"
                >
                  <UserPlus className="w-3.5 h-3.5" /> Add Customer
                </button>
                <button
                  type="button"
                  onClick={() => {
                    localStorage.removeItem(STAFF_TOKEN_KEY);
                    setToken(null);
                    setStaff(null);
                  }}
                  className="px-3 py-2 rounded-md bg-zinc-950 hover:border-red-700 border border-zinc-800 text-zinc-400 hover:text-red-400 font-medium text-xs transition-colors flex items-center gap-1"
                >
                  <LogOut className="w-3.5 h-3.5" /> Logout
                </button>
              </div>
            </div>

            {overview && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-[#111113] border border-zinc-800 rounded-md p-4">
                  <p className="text-[11px] uppercase tracking-wider text-zinc-500">
                    Total Revenue
                  </p>
                  <p className="text-2xl font-bold text-zinc-100 font-mono tabular-nums mt-1">
                    ₹{overview.kpis.totalRevenue}
                  </p>
                  <p className="text-[11px] text-zinc-500 font-mono mt-1">
                    Today: ₹{overview.kpis.todayRevenue}
                  </p>
                </div>
                <div className="bg-[#111113] border border-zinc-800 rounded-md p-4">
                  <p className="text-[11px] uppercase tracking-wider text-zinc-500">
                    PS5 / PS4 Revenue
                  </p>
                  <p className="text-lg font-bold text-zinc-100 font-mono tabular-nums mt-1">
                    <span className="text-red-400">
                      ₹{overview.kpis.ps5Revenue}
                    </span>{" "}
                    /{" "}
                    <span className="text-zinc-300">
                      ₹{overview.kpis.ps4Revenue}
                    </span>
                  </p>
                  <p className="text-[11px] text-zinc-500 mt-1">
                    {overview.kpis.totalSessions} total sessions
                  </p>
                </div>
                <div className="bg-[#111113] border border-zinc-800 rounded-md p-4">
                  <p className="text-[11px] uppercase tracking-wider text-zinc-500">
                    Players
                  </p>
                  <p className="text-2xl font-bold text-zinc-100 font-mono tabular-nums mt-1">
                    {overview.kpis.totalCustomers}
                  </p>
                  <p className="text-[11px] text-zinc-500 mt-1">
                    {overview.kpis.activePlayers} active now
                  </p>
                </div>
                <div className="bg-[#111113] border border-zinc-800 rounded-md p-4">
                  <p className="text-[11px] uppercase tracking-wider text-zinc-500">
                    Hardware
                  </p>
                  <p className="text-2xl font-bold text-zinc-100 font-mono tabular-nums mt-1">
                    {overview.kpis.totalConsoles} Units
                  </p>
                  <p className="text-[11px] text-zinc-500 font-mono mt-1">
                    {overview.consoles.filter((c) => c.type === "PS5").length}{" "}
                    PS5 &middot;{" "}
                    {overview.consoles.filter((c) => c.type === "PS4").length}{" "}
                    PS4
                  </p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-6 bg-[#111113] border border-zinc-800 rounded-md p-5">
                <div className="flex items-center justify-between mb-4 gap-2">
                  <div>
                    <h3 className="font-semibold text-sm text-zinc-100">
                      Stations, Hourly Rates &amp; Alert
                    </h3>
                    <span className="text-[11px] font-mono text-zinc-500">
                      MySQL Persisted
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => openAddConsoleModal("PS5")}
                    className="px-3 py-1.5 rounded bg-red-600 hover:bg-red-700 text-white font-semibold text-xs transition-colors flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Console
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4 p-3.5 bg-[#09090b] rounded-md border border-zinc-800">
                  <div>
                    <label className="block text-[11px] font-medium text-red-400 mb-1">
                      PS5 Rate (₹/hr)
                    </label>
                    <input
                      type="number"
                      min={10}
                      step={10}
                      value={ps5RateInput}
                      onChange={(e) => setPs5RateInput(Number(e.target.value))}
                      className="w-full bg-[#111113] border border-zinc-800 rounded px-3 py-1.5 text-sm font-mono text-zinc-100 focus:outline-none focus:border-red-600"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-300 mb-1">
                      PS4 Rate (₹/hr)
                    </label>
                    <input
                      type="number"
                      min={10}
                      step={10}
                      value={ps4RateInput}
                      onChange={(e) => setPs4RateInput(Number(e.target.value))}
                      className="w-full bg-[#111113] border border-zinc-800 rounded px-3 py-1.5 text-sm font-mono text-zinc-100 focus:outline-none focus:border-red-600"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-300 mb-1">
                      Alert (Mins)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={warningMinsInput}
                        onChange={(e) =>
                          setWarningMinsInput(Number(e.target.value))
                        }
                        className="w-full bg-[#111113] border border-zinc-800 rounded px-3 py-1.5 text-sm font-mono text-zinc-100 focus:outline-none focus:border-red-600"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveRates()}
                        className="px-3 py-1.5 rounded bg-red-600 hover:bg-red-600-700 text-white font-semibold text-xs transition-colors"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  {overview?.consoles.map((c) => {
                    const isOccupied = c.status === "OCCUPIED";
                    const isMaint = c.status === "MAINTENANCE";
                    return (
                      <div
                        key={c.id}
                        className="flex items-center justify-between p-3 rounded-md bg-[#09090b] border border-zinc-800"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 p-1 rounded bg-[#111113] border border-zinc-800 flex items-center justify-center shrink-0">
                            <img
                              src={
                                c.type === "PS5"
                                  ? "/assets/ps5.png"
                                  : "/assets/ps4.png"
                              }
                              alt={c.name}
                              className="h-8 w-auto object-contain"
                            />
                          </div>
                          {/* <span
                            className={`px-2 py-0.5 rounded text-xs font-mono font-bold ${c.type === "PS5"
                              ? "bg-red-600/15 text-red-400 border border-red-900/60"
                              : "bg-zinc-900 text-zinc-300 border border-zinc-800"
                              }`}
                          >
                            {c.id}
                          </span> */}
                          <div>
                            <p className="text-xs font-semibold text-zinc-200">
                              {c.name}{" "}
                              <span className="text-zinc-500 font-mono">
                                (₹{c.hourlyRate}/hr)
                              </span>
                            </p>
                            <p className="text-[11px] text-zinc-500 font-mono">
                              {c.status}
                            </p>
                          </div>
                        </div>
                        {isOccupied ? (
                          <span className="text-[11px] text-red-400 font-mono">
                            IN SESSION
                          </span>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleToggleMaintenance(c.id)}
                              className={`px-3 py-1.5 rounded text-xs font-medium border transition-colors ${isMaint
                                ? "bg-red-600/15 border-red-800 text-red-300 hover:bg-red-600/25"
                                : "bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-red-800 hover:text-red-400"
                                }`}
                            >
                              {isMaint ? "Set Available" : "Set Maintenance"}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleRemoveConsole(c.id)}
                              className="p-1.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-400 hover:border-red-700 hover:text-red-400 transition-colors"
                              title={`Remove ${c.id}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-6 bg-[#111113] border border-zinc-800 rounded-md p-5 flex flex-col">
                <div className="flex items-center justify-between mb-4 gap-2">
                  <h3 className="font-semibold text-sm text-zinc-100">
                    Registered Players
                  </h3>
                  <input
                    type="text"
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Search name, ID, phone..."
                    className="bg-[#09090b] border border-zinc-800 rounded-md px-3 py-1.5 text-xs text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-red-600"
                  />
                </div>
                <div className="overflow-x-auto flex-1 max-h-96 overflow-y-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-zinc-800 text-[11px] uppercase text-zinc-500">
                        <th className="pb-2  font-medium">Player ID</th>
                        <th className="pb-2  font-medium">Name</th>
                        <th className="pb-2  font-medium">Phone</th>
                        <th className="pb-2  font-medium">Sessions</th>
                        <th className="pb-2  font-medium text-right">QR Pass</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/70 text-xs">
                      {filteredCustomers.map((c) => (
                        <tr key={c.id}>
                          <td className="py-2.5 pr-2 font-mono text-red-400 font-semibold">
                            {c.customerCode}
                          </td>
                          <td className="py-2.5 pr-2 font-medium text-zinc-200">
                            {c.name}
                          </td>
                          <td className="py-2.5 pr-2 text-zinc-400 font-mono">
                            {c.phone}
                          </td>
                          <td className="py-2.5 pr-2 text-zinc-400 font-mono">
                            {c._count?.sessions ?? 0}
                          </td>
                          <td className="py-2.5 pr-2 text-right">
                            <button
                              type="button"
                              onClick={() => setQrPreviewCustomer(c)}
                              className="text-zinc-300 hover:text-red-400 font-medium transition-colors"
                            >
                              View QR
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="bg-[#111113] border border-zinc-800 rounded-md p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <h3 className="font-semibold text-sm text-zinc-100">
                  Session Audit Log
                </h3>
                <select
                  value={logFilter}
                  onChange={(e) => {
                    const next = e.target.value;
                    setLogFilter(next);
                    if (token) void loadAdminData(token, next);
                  }}
                  className="bg-[#09090b] border border-zinc-800 rounded-md px-3 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-red-600"
                >
                  <option value="all">All Sessions</option>
                  <option value="ACTIVE">Active Only</option>
                  <option value="COMPLETED">Completed Only</option>
                  <option value="PS5">PS5 Sessions</option>
                  <option value="PS4">PS4 Sessions</option>
                </select>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-zinc-800 text-[11px] uppercase text-zinc-500">
                      <th className="pb-2.5 pr-2.5 font-medium">Session</th>
                      <th className="pb-2.5 pr-13 font-medium">Player</th>
                      <th className="pb-2.5 pr-2.5 font-medium">Console</th>
                      <th className="pb-2.5 pr-2.5 font-medium">Check-In</th>
                      <th className="pb-2.5 pr-2.5 font-medium">Duration</th>
                      <th className="pb-2.5 pr-2.5 font-medium">Status</th>
                      <th className="pb-2.5 pr-2.5 font-medium text-right">Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/70 text-xs">
                    {!overview || overview.sessions.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="py-6 text-center text-zinc-500"
                        >
                          No sessions match this filter.
                        </td>
                      </tr>
                    ) : (
                      overview.sessions.map((s) => (
                        <tr key={s.id}>
                          <td className="py-2.5 pr-2 font-mono text-zinc-500">
                            {s.sessionCode}
                          </td>
                          <td className="py-2.5 pr-2 font-medium text-zinc-200">
                            <p className="pb-1">{s.customer?.name}{" "}</p>
                            <span className="text-[11px] text-zinc-500 font-mono">
                              ({s.customer?.customerCode})
                            </span>
                          </td>
                          <td
                            className={`py-2.5 pr-2 font-mono font-semibold ${s.console?.type === "PS5"
                              ? "text-red-400"
                              : "text-zinc-300"
                              }`}
                          >
                            {s.consoleId}
                          </td>
                          <td className="py-2.5 pr-2 text-zinc-400 font-mono">
                            {new Date(s.checkInTime).toLocaleDateString()}{" "}
                            {formatShortTime(s.checkInTime)}
                          </td>
                          <td className="py-2.5 pr-2 text-zinc-300">
                            {formatDurationLabel(s.durationMins)}
                          </td>
                          <td className="py-2.5 pr-2 ">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase ${s.status === "ACTIVE"
                                ? "bg-red-600/15 text-red-400 border border-red-800/60"
                                : "bg-zinc-900 text-zinc-400 border border-zinc-800"
                                }`}
                            >
                              {s.status}
                            </span>
                          </td>
                          <td className="py-2.5 pr-2 text-right font-mono font-semibold text-zinc-100">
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
        )}
      </main>

      {showAddConsoleModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#111113] border border-zinc-800 rounded-md max-w-sm w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <h3 className="font-semibold text-sm text-zinc-100">
                Add Console Station
              </h3>
              <button
                onClick={() => setShowAddConsoleModal(false)}
                className="text-zinc-500 hover:text-zinc-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddConsole} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Console Type
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(["PS5", "PS4"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        const existing = overview?.consoles ?? [];
                        const existingIds = new Set(existing.map((c) => c.id));
                        let n = existing.filter((c) => c.type === t).length + 1;
                        while (existingIds.has(`${t}-${String(n).padStart(2, "0")}`)) {
                          n += 1;
                        }
                        setNewConsoleType(t);
                        setNewConsoleId(`${t}-${String(n).padStart(2, "0")}`);
                        setNewConsoleName(`${t} Station ${String(n).padStart(2, "0")}`);
                        setNewConsoleRate(t === "PS5" ? ps5RateInput : ps4RateInput);
                      }}
                      className={`py-2 rounded-md border text-xs font-semibold transition-colors ${newConsoleType === t
                        ? "border-red-600 bg-red-600/15 text-red-300"
                        : "border-zinc-800 bg-[#09090b] text-zinc-400 hover:border-zinc-700"
                        }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Station ID
                </label>
                <input
                  type="text"
                  required
                  value={newConsoleId}
                  onChange={(e) => setNewConsoleId(e.target.value.toUpperCase())}
                  placeholder="PS5-03"
                  className="w-full bg-[#09090b] border border-zinc-800 rounded-md px-3 py-2 text-sm font-mono text-zinc-100 focus:outline-none focus:border-red-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Display Name
                </label>
                <input
                  type="text"
                  required
                  value={newConsoleName}
                  onChange={(e) => setNewConsoleName(e.target.value)}
                  placeholder="PS5 Station 03"
                  className="w-full bg-[#09090b] border border-zinc-800 rounded-md px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-red-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Hourly Rate (₹)
                </label>
                <input
                  type="number"
                  required
                  min={10}
                  step={10}
                  value={newConsoleRate}
                  onChange={(e) => setNewConsoleRate(Number(e.target.value) || 0)}
                  className="w-full bg-[#09090b] border border-zinc-800 rounded-md px-3 py-2 text-sm font-mono text-zinc-100 focus:outline-none focus:border-red-600"
                />
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowAddConsoleModal(false)}
                  className="flex-1 py-2 rounded-md bg-zinc-900 border border-zinc-800 text-zinc-300 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addingConsole}
                  className="flex-1 py-2 rounded-md bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-semibold"
                >
                  {addingConsole ? "Adding..." : "Add Station"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showNewCustModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#111113] border border-zinc-800 rounded-md max-w-sm w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <h3 className="font-semibold text-sm text-zinc-100">
                Add New Player
              </h3>
              <button
                onClick={() => setShowNewCustModal(false)}
                className="text-zinc-500 hover:text-zinc-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateCustomer} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={newCustName}
                  onChange={(e) => setNewCustName(e.target.value)}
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
                  className="w-full bg-[#09090b] border border-zinc-800 rounded-md px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-red-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Initial Password
                </label>
                <input
                  type="text"
                  required
                  value={newCustPass}
                  onChange={(e) => setNewCustPass(e.target.value)}
                  className="w-full bg-[#09090b] border border-zinc-800 rounded-md px-3 py-2 text-sm text-zinc-100 font-mono focus:outline-none focus:border-red-600"
                />
              </div>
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
                  Create Player
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {qrPreviewCustomer && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#111113] border border-zinc-800 rounded-md max-w-xs w-full p-6 text-center shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <span className="px-2 py-0.5 rounded bg-zinc-950 border border-red-800/70 text-red-400 text-xs font-mono font-bold">
                {qrPreviewCustomer.customerCode}
              </span>
              <button
                onClick={() => setQrPreviewCustomer(null)}
                className="text-zinc-500 hover:text-zinc-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <h4 className="font-semibold text-zinc-100 text-base">
              {qrPreviewCustomer.name}
            </h4>
            <p className="text-xs text-zinc-400 font-mono mb-4">
              {qrPreviewCustomer.phone}
            </p>
            <div className="bg-white p-3 rounded-md inline-block border border-zinc-700">
              <QRCodeSVG
                value={JSON.stringify({
                  app: "Trigon",
                  customerCode: qrPreviewCustomer.customerCode,
                  qrToken: qrPreviewCustomer.qrToken,
                })}
                size={168}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
