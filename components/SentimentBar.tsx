"use client";

import type { SentimentCounts } from "@/lib/types";

interface SentimentBarProps {
  sentiment: SentimentCounts;
  showLabels?: boolean;
  height?: "sm" | "md";
}

export function SentimentBar({ sentiment, showLabels = false, height = "sm" }: SentimentBarProps) {
  const total = sentiment.pos + sentiment.neu + sentiment.neg;
  if (total === 0) return null;

  const posPct = (sentiment.pos / total) * 100;
  const neuPct = (sentiment.neu / total) * 100;
  const negPct = (sentiment.neg / total) * 100;
  const hClass = height === "md" ? "h-2.5" : "h-1.5";

  return (
    <div className="w-full">
      <div
        className={`flex w-full ${hClass} overflow-hidden rounded-full bg-stone-200/70`}
        role="img"
        aria-label={`Sentiment: ${sentiment.pos} positive, ${sentiment.neu} neutral, ${sentiment.neg} negative`}
      >
        {posPct > 0 && (
          <div className="bg-emerald-600 transition-all" style={{ width: `${posPct}%` }} />
        )}
        {neuPct > 0 && (
          <div className="bg-amber-400 transition-all" style={{ width: `${neuPct}%` }} />
        )}
        {negPct > 0 && (
          <div className="bg-rose-500 transition-all" style={{ width: `${negPct}%` }} />
        )}
      </div>
      {showLabels && (
        <div className="mt-1.5 flex items-center justify-between text-xs text-stone-600 tabular-nums">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-600" />
            {sentiment.pos} positive ({Math.round(posPct)}%)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-amber-400" />
            {sentiment.neu} neutral
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-rose-500" />
            {sentiment.neg} negative
          </span>
        </div>
      )}
    </div>
  );
}
