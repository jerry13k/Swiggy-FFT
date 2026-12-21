"use client";

import { useEffect } from "react";
import { ExternalLink, X, UtensilsCrossed, CalendarCheck } from "lucide-react";
import { SWIGGY_MCP_DOC_INFO } from "@/lib/swiggy/types";

interface SwiggyInfoModalProps {
  open: boolean;
  onClose: () => void;
}

export function SwiggyInfoModal({ open, onClose }: SwiggyInfoModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="swiggy-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-stone-200 bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center rounded-full bg-orange-50 px-2.5 py-0.5 text-xs font-semibold text-orange-800 border border-orange-200">
              Demo Mode (SWIGGY_MODE=mock)
            </span>
            <h2 id="swiggy-modal-title" className="mt-2 text-lg font-bold text-stone-900">
              Live Swiggy MCP Integration
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-900"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-stone-600">
          In mock mode, FEXI Map intentionally does <strong>not</strong> fabricate availability, prices,
          ratings, or Swiggy links. When connected locally via{" "}
          <code className="rounded bg-stone-100 px-1 py-0.5 text-xs">npm run swiggy:snapshot</code> or{" "}
          <code className="rounded bg-stone-100 px-1 py-0.5 text-xs">SWIGGY_MODE=live</code>, it calls
          Swiggy&apos;s official Builders Club MCP servers using OAuth:
        </p>

        <div className="mt-4 space-y-3">
          {SWIGGY_MCP_DOC_INFO.servers.map((server, idx) => (
            <div
              key={server.endpoint}
              className="rounded-xl border border-stone-200 bg-stone-50/70 p-3.5"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-stone-900">
                {idx === 0 ? (
                  <UtensilsCrossed className="h-4 w-4 text-[#E85D04]" />
                ) : (
                  <CalendarCheck className="h-4 w-4 text-[#E85D04]" />
                )}
                {server.name}
              </div>
              <p className="mt-1 font-mono text-xs text-stone-500">{server.endpoint}</p>
              <p className="mt-1.5 text-xs text-stone-600">{server.purpose}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {server.tools.map((t) => (
                  <code
                    key={t}
                    className="rounded-md border border-stone-200 bg-white px-1.5 py-0.5 text-[11px] font-medium text-stone-700"
                  >
                    {t}
                  </code>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-5 flex items-center justify-between gap-3 border-t border-stone-200 pt-4">
          <a
            href={SWIGGY_MCP_DOC_INFO.docsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#E85D04] hover:underline"
          >
            Official Swiggy MCP Docs
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-stone-900 px-4 py-2 text-xs font-semibold text-white hover:bg-stone-800"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
