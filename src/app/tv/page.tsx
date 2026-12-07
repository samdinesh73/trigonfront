"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Tv, ArrowRight } from "lucide-react";
import { apiRequest, type PublicConsoleRecord } from "@/lib/api";

export default function TvSelectorPage() {
  const [consoles, setConsoles] = useState<PublicConsoleRecord[]>([]);

  useEffect(() => {
    apiRequest<{ consoles: PublicConsoleRecord[] }>("/public/lounge-status")
      .then((res) => setConsoles(res.consoles))
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 flex items-center justify-center p-6">
      <div className="max-w-2xl w-full bg-[#111113] border border-zinc-800 rounded-md p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded bg-zinc-950 border border-red-800/70 flex items-center justify-center text-red-500">
            <Tv className="w-4 h-4" />
          </div>
          <div>
            <h1 className="text-base font-bold">TV Corner HUD Display</h1>
            <p className="text-xs text-zinc-400">
              Select a PS5 or PS4 station to preview its TV corner countdown.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {consoles.map((c) => (
            <Link
              key={c.id}
              href={`/tv/${encodeURIComponent(c.id)}`}
              className="p-4 bg-[#09090b] border border-zinc-800 hover:border-red-600 rounded-md flex items-center justify-between transition-colors"
            >
              <div>
                <p className="font-mono text-xs font-bold text-red-400">
                  {c.id}
                </p>
                <p className="text-xs text-zinc-300 mt-0.5">{c.name}</p>
              </div>
              <ArrowRight className="w-4 h-4 text-zinc-500" />
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
