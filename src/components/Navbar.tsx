"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Gamepad2,
  QrCode,
  UserRound,
  ShieldCheck,
  Volume2,
  VolumeX,
  Bell,
} from "lucide-react";

interface NavbarProps {
  isMuted?: boolean;
  onToggleMute?: () => void;
  onTestAlarm?: () => void;
  activeCount?: number;
}

export function Navbar({
  isMuted = false,
  onToggleMute,
  onTestAlarm,
  activeCount,
}: NavbarProps) {
  const pathname = usePathname();

  const isStaffView =
    pathname?.startsWith("/attendant") || pathname?.startsWith("/admin");

  const navItems = isStaffView
    ? [
        {
          href: "/attendant",
          label: "Counter",
          icon: QrCode,
          badge: activeCount,
        },
        {
          href: "/admin",
          label: "Admin",
          icon: ShieldCheck,
        },
        {
          href: "/",
          label: "Public Home",
          icon: Gamepad2,
        },
      ]
    : [
        {
          href: "/",
          label: "Stations & Book",
          icon: Gamepad2,
        },
        {
          href: "/customer",
          label: "Player Pass",
          icon: UserRound,
        },
      ];

  return (
    <header className="sticky top-0 z-40 bg-[#0b0b0d]/95 backdrop-blur-sm border-b border-zinc-800/90">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between py-3 gap-3">
          <div className="flex items-center justify-between">
            <Link href="/" className="flex items-center gap-3 group">
              <div className="w-9 h-9 rounded-md bg-zinc-950 border border-red-700/80 flex items-center justify-center group-hover:border-red-500 transition-colors">
                <Gamepad2 className="w-4 h-4 text-red-500" />
              </div>
              <div>
                <h1 className="text-sm font-bold tracking-widest uppercase text-zinc-100">
                  Trigon<span className="text-red-600">Gaming</span>
                </h1>
                {/* <p className="text-[11px] text-zinc-500 font-mono">
                  2x PS5 / 4x PS4
                </p> */}
              </div>
            </Link>

            {onToggleMute && onTestAlarm && (
              <div className="flex items-center gap-1.5 md:hidden">
                <button
                  onClick={onToggleMute}
                  className="p-2 rounded-md bg-zinc-900 border border-zinc-800 text-zinc-300 hover:border-zinc-700 transition-colors"
                  title="Toggle 5-Min Alarm Sound"
                >
                  {isMuted ? (
                    <VolumeX className="w-4 h-4 text-red-500" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-zinc-200" />
                  )}
                </button>
                <button
                  onClick={onTestAlarm}
                  className="p-2 rounded-md bg-zinc-900 border border-zinc-800 text-zinc-300 hover:border-red-700 transition-colors"
                  title="Test Alarm Chime"
                >
                  <Bell className="w-4 h-4 text-red-500" />
                </button>
              </div>
            )}
          </div>

          <nav className="flex items-center bg-[#070709] p-1 rounded-md border border-zinc-800/90 overflow-x-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex-1 md:flex-none flex items-center justify-center gap-2 px-4 py-1.5 rounded text-xs tracking-wide transition-colors whitespace-nowrap ${isActive
                    ? "font-semibold bg-red-600 text-white"
                    : "font-medium text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900"
                    }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                  {typeof item.badge === "number" && (
                    <span
                      className={`ml-0.5 px-1.5 py-0.5 text-[10px] rounded font-mono ${isActive
                        ? "bg-black/30 text-white"
                        : "bg-zinc-900 text-zinc-300 border border-zinc-800"
                        }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          {onToggleMute && onTestAlarm ? (
            <div className="hidden md:flex items-center gap-2">
              <button
                onClick={onToggleMute}
                className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-zinc-950 border border-zinc-800 text-xs font-medium text-zinc-300 hover:border-zinc-700 transition-colors"
              >
                {isMuted ? (
                  <>
                    <VolumeX className="w-3.5 h-3.5 text-red-500" />
                    <span className="text-red-400">Muted</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-3.5 h-3.5 text-zinc-300" />
                    <span>Alarm On</span>
                  </>
                )}
              </button>
              <button
                onClick={onTestAlarm}
                className="p-2 rounded-md bg-zinc-950 border border-zinc-800 text-zinc-300 hover:border-red-700 hover:text-red-400 transition-colors"
                title="Test 5-Min Warning Chime"
              >
                <Bell className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="hidden md:block w-24" />
          )}
        </div>
      </div>
    </header>
  );
}
