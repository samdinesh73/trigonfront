const RAW_API_BASE = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api"
).replace(/\/+$/, "");

const CONFIGURED_API_BASE = RAW_API_BASE.endsWith("/api")
  ? RAW_API_BASE
  : `${RAW_API_BASE}/api`;

export function getApiBase(): string {
  if (typeof window !== "undefined") {
    try {
      const url = new URL(CONFIGURED_API_BASE);
      if (url.hostname === "localhost" || url.hostname === "127.0.0.1") {
        url.hostname = window.location.hostname;
        return url.toString().replace(/\/+$/, "");
      }
    } catch {
      // Fallback to configured URL
    }
  }
  return CONFIGURED_API_BASE;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(`${getApiBase()}${path}`, {
    ...options,
    headers,
    cache: "no-store",
  });

  if (!res.ok) {
    let errorMsg = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data?.error) errorMsg = data.error;
    } catch {
      // ignore json parse failure
    }
    throw new Error(errorMsg);
  }

  return res.json() as Promise<T>;
}

export interface CustomerProfile {
  id: number;
  customerCode: string;
  name: string;
  phone: string;
  qrToken: string;
  createdAt?: string;
}

export interface StaffProfile {
  id: number;
  username: string;
  name: string;
  role: "ADMIN" | "ATTENDANT";
}

export interface SessionRecord {
  id: number;
  sessionCode: string;
  customerId: number;
  consoleId: string;
  checkInTime: string;
  endTime: string;
  actualEndTime?: string | null;
  durationMins: number;
  hourlyRate: number;
  totalPrice: number;
  status: "ACTIVE" | "COMPLETED" | "CANCELLED";
  warned5Min: boolean;
  alarmAcknowledged: boolean;
  customer?: {
    id: number;
    customerCode: string;
    name: string;
    phone: string;
  };
  console?: {
    id: string;
    name: string;
    type: "PS5" | "PS4";
  };
}

export interface ConsoleRecord {
  id: string;
  name: string;
  type: "PS5" | "PS4";
  status: "AVAILABLE" | "OCCUPIED" | "MAINTENANCE";
  hourlyRate: number;
  activeSession?: SessionRecord | null;
}

export interface NotificationRecord {
  id: number;
  sessionId: number;
  customerId: number;
  target: "BOTH" | "ATTENDANT" | "CUSTOMER";
  type: string;
  title: string;
  message: string;
  isReadAttendant: boolean;
  isReadCustomer: boolean;
  createdAt: string;
}

export interface PublicConsoleRecord {
  id: string;
  name: string;
  type: "PS5" | "PS4";
  status: "AVAILABLE" | "OCCUPIED" | "MAINTENANCE";
  hourlyRate: number;
  pendingBookingsCount: number;
  activeUntil: string | null;
}

export interface PreBookingRecord {
  id: number;
  bookingCode: string;
  customerId: number;
  consoleId: string;
  durationMins: number;
  estimatedPrice: number;
  preferredTime?: string | null;
  notes?: string | null;
  status: "PENDING" | "CONFIRMED" | "STARTED" | "CANCELLED";
  confirmedAt?: string | null;
  sessionId?: number | null;
  createdAt: string;
  customer?: {
    id: number;
    customerCode: string;
    name: string;
    phone: string;
  };
  console?: {
    id: string;
    name: string;
    type: "PS5" | "PS4";
    status?: "AVAILABLE" | "OCCUPIED" | "MAINTENANCE";
    hourlyRate?: number;
  };
  session?: {
    id: number;
    sessionCode: string;
    checkInTime: string;
    endTime: string;
    status: "ACTIVE" | "COMPLETED" | "CANCELLED";
  } | null;
}
