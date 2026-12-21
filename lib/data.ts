import fs from "fs";
import path from "path";
import type { IngestStats, Place, ReviewQueueItem } from "./types";

const PROCESSED_DIR = path.join(process.cwd(), "data", "processed");

export function loadPlaces(): Place[] {
  const file = path.join(PROCESSED_DIR, "places.json");
  if (!fs.existsSync(file)) return [];
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf-8"));
    return Array.isArray(data) ? (data as Place[]) : [];
  } catch {
    return [];
  }
}

export function loadAllChatPlaces(): Array<Place & { pinned?: boolean }> {
  const chatFile = path.join(PROCESSED_DIR, "chat-places.json");
  if (fs.existsSync(chatFile)) {
    try {
      const data = JSON.parse(fs.readFileSync(chatFile, "utf-8"));
      if (Array.isArray(data) && data.length > 0) {
        return data as Array<Place & { pinned?: boolean }>;
      }
    } catch {
      // fall through
    }
  }
  return loadPlaces().map((p) => ({ ...p, pinned: true }));
}

export function loadReviewQueue(): ReviewQueueItem[] {
  const file = path.join(PROCESSED_DIR, "review-queue.json");
  if (!fs.existsSync(file)) return [];
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf-8"));
    return Array.isArray(data) ? (data as ReviewQueueItem[]) : [];
  } catch {
    return [];
  }
}

export function loadStats(): IngestStats | null {
  const file = path.join(PROCESSED_DIR, "stats.json");
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, "utf-8")) as IngestStats;
  } catch {
    return null;
  }
}
