"use client";

import React from "react";
import Link from "next/link";
import { Navbar } from "@/components/Navbar";
import { QrCode, UserRound, ShieldCheck, ArrowRight, Bell } from "lucide-react";

export default function HomePage() {
  const portals = [
    {
      href: "/customer",
      title: "Player Pass",
      subtitle: "Customer Login & QR Code",
      desc: "Sign in or register to access your personal QR pass, live console countdown, session history, and 5-minute end alerts.",
      icon: UserRound,
      tag: "Customer",
    },
    {
      href: "/attendant",
      title: "Attendant Counter",
      subtitle: "QR Check-In & Floor Control",
      desc: "Scan customer QR passes with camera or ID, mark check-in time, assign 2x PS5 or 4x PS4 stations, and monitor 5-minute alarms.",
      icon: QrCode,
      tag: "Counter",
    },
    {
      href: "/admin",
      title: "Admin Panel",
      subtitle: "Lounge Management & Audit",
      desc: "Owner control panel for PS5/PS4 hourly rates, console maintenance status, registered players, session logs, and CSV export.",
      icon: ShieldCheck,
      tag: "Owner",
    },
  ];

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="max-w-2xl mb-10">
          <p className="text-[11px] font-mono uppercase tracking-widest text-red-500 mb-2">
            Gaming Center Operations
          </p>
          <h2 className="text-3xl font-bold text-zinc-100 tracking-tight">
            Trigon Gaming Lounge Control
          </h2>
          <p className="text-sm text-zinc-400 mt-2 leading-relaxed">
            Station management for 2 PlayStation 5 and 4 PlayStation 4 units with QR check-in and dual-end 5-minute session alerts.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {portals.map((p) => {
            const Icon = p.icon;
            return (
              <Link
                key={p.href}
                href={p.href}
                className="group bg-[#111113] border border-zinc-800 hover:border-red-700/80 rounded-md p-6 flex flex-col justify-between transition-colors"
              >
                <div>
                  <div className="flex items-center justify-between mb-5">
                    <div className="w-10 h-10 rounded-md bg-zinc-950 border border-zinc-800 group-hover:border-red-700/80 flex items-center justify-center transition-colors">
                      <Icon className="w-5 h-5 text-red-500" />
                    </div>
                    <span className="px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800 text-[10px] font-mono uppercase tracking-wider text-zinc-400">
                      {p.tag}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-zinc-100">
                    {p.title}
                  </h3>
                  <p className="text-xs font-medium text-red-400 mt-0.5">
                    {p.subtitle}
                  </p>
                  <p className="text-xs text-zinc-400 mt-3 leading-relaxed">
                    {p.desc}
                  </p>
                </div>

                <div className="mt-6 pt-4 border-t border-zinc-800/80 flex items-center justify-between text-xs font-semibold text-zinc-300 group-hover:text-red-400 transition-colors">
                  <span>Open {p.title}</span>
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                </div>
              </Link>
            );
          })}
        </div>

        <div className="mt-8 bg-[#111113] border border-zinc-800 rounded-md p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-md bg-zinc-950 border border-red-900/60 flex items-center justify-center text-red-500 shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs font-semibold text-zinc-100">
                Dual-End 5-Minute Session Alarm
              </p>
              <p className="text-xs text-zinc-400 mt-0.5">
                Keep Counter (/attendant) and Player Pass (/customer) open to receive simultaneous audio chimes and alerts 5 minutes before end time.
              </p>
            </div>
          </div>
          <Link
            href="/attendant"
            className="shrink-0 px-4 py-2 rounded-md bg-red-600 hover:bg-red-600-700 text-white font-semibold text-xs transition-colors"
          >
            Open Counter
          </Link>
        </div>
      </main>
    </div>
  );
}
