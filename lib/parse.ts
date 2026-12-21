import crypto from "crypto";

export interface ParsedMessage {
  id: string;
  date: string; // ISO YYYY-MM-DD
  time: string; // HH:MM:SS (24h)
  rawDate: string;
  rawTime: string;
  sender: string;
  text: string;
}

export interface ParseResult {
  messages: ParsedMessage[];
  dateOrder: "DD/MM" | "MM/DD";
  droppedSystemLines: number;
  droppedMediaOrDeleted: number;
  duplicatesRemoved: number;
}

// Android: "DD/MM/YY, h:mm am - Sender: text" (or 24h, optional seconds, optional dash variants)
const ANDROID_LINE_RE =
  /^(\d{1,2}\/\d{1,2}\/\d{2,4}),\s+(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]\.?m\.?)?)\s*[-–—]\s*(.*)$/i;

// iOS: "[DD/MM/YY, h:mm:ss PM] Sender: text" (or 24h, optional seconds)
const IOS_LINE_RE =
  /^\[(\d{1,2}\/\d{1,2}\/\d{2,4}),\s+(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]\.?m\.?)?)\]\s*(.*)$/i;

const EDITED_MARKER_RE = /\s*<This message was edited>\s*/gi;

const MEDIA_OR_DELETED_PATTERNS: RegExp[] = [
  /^<media omitted>$/i,
  /^image omitted$/i,
  /^video omitted$/i,
  /^audio omitted$/i,
  /^sticker omitted$/i,
  /^gif omitted$/i,
  /^document omitted$/i,
  /^<sticker omitted>$/i,
  /^<gif omitted>$/i,
  /^<video omitted>$/i,
  /^<image omitted>$/i,
  /^<audio omitted>$/i,
  /^this message was deleted\.?$/i,
  /^you deleted this message\.?$/i,
  /^waiting for this message\..*$/i,
  /^null$/i,
];

const SYSTEM_CONTENT_PATTERNS: RegExp[] = [
  /^messages and calls are end-to-end encrypted/i,
  /^\[system notification\]$/i,
  /^-\s+/, // iOS exported group events like "- Alice added Bob" or "- Bob joined via invite link"
];

/**
 * Strip invisible directional marks (U+200E, U+200F, BOM) and normalize narrow/non-breaking spaces.
 */
export function cleanLine(line: string): string {
  return line
    .replace(/[\u200E\u200F\uFEFF]/g, "")
    .replace(/[\u202F\u00A0]/g, " ")
    .replace(/\r$/, "");
}

function matchHeader(
  line: string,
): { rawDate: string; rawTime: string; rest: string } | null {
  const ios = IOS_LINE_RE.exec(line);
  if (ios && ios[1] && ios[2] !== undefined && ios[3] !== undefined) {
    return { rawDate: ios[1], rawTime: ios[2].trim(), rest: ios[3] };
  }
  const android = ANDROID_LINE_RE.exec(line);
  if (android && android[1] && android[2] !== undefined && android[3] !== undefined) {
    return { rawDate: android[1], rawTime: android[2].trim(), rest: android[3] };
  }
  return null;
}

/**
 * Auto-detect DD/MM vs MM/DD.
 * Rule: if any first number > 12 -> DD/MM.
 * Else if any second number > 12 -> MM/DD.
 * Else default to DD/MM (Indian standard).
 */
export function detectDateOrder(rawDates: string[]): "DD/MM" | "MM/DD" {
  let sawFirstOver12 = false;
  let sawSecondOver12 = false;

  for (const d of rawDates) {
    const parts = d.split("/");
    if (parts.length !== 3) continue;
    const first = Number(parts[0]);
    const second = Number(parts[1]);
    if (Number.isFinite(first) && first > 12) sawFirstOver12 = true;
    if (Number.isFinite(second) && second > 12) sawSecondOver12 = true;
  }

  if (sawFirstOver12) return "DD/MM";
  if (sawSecondOver12) return "MM/DD";
  return "DD/MM";
}

function normalizeYear(rawYear: string): number {
  const y = Number(rawYear);
  if (y >= 100) return y;
  return y >= 70 ? 1900 + y : 2000 + y;
}

export function normalizeDate(rawDate: string, order: "DD/MM" | "MM/DD"): string {
  const [p1 = "1", p2 = "1", p3 = "2026"] = rawDate.split("/");
  const day = order === "DD/MM" ? Number(p1) : Number(p2);
  const month = order === "DD/MM" ? Number(p2) : Number(p1);
  const year = normalizeYear(p3);
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function normalizeTime(rawTime: string): string {
  const trimmed = rawTime.trim().toLowerCase();
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?$/.exec(trimmed);
  if (!match) return rawTime;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = match[3] ? Number(match[3]) : 0;
  const meridiem = match[4]?.replace(/\./g, "");

  if (meridiem === "pm" && hour < 12) hour += 12;
  if (meridiem === "am" && hour === 12) hour = 0;

  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:${String(second).padStart(2, "0")}`;
}

function splitSenderAndText(rest: string): { sender: string; text: string } | null {
  const trimmed = rest.trimStart();
  if (SYSTEM_CONTENT_PATTERNS.some((re) => re.test(trimmed))) {
    return null;
  }

  const colonIdx = trimmed.indexOf(":");
  if (colonIdx <= 0) return null;

  const sender = trimmed.slice(0, colonIdx).trim();
  const text = trimmed.slice(colonIdx + 1).trim();
  if (!sender) return null;

  // Guard against system lines that happen to contain a colon later in the sentence
  if (
    /\b(changed the subject|changed this group|added|removed|left|joined using|joined via|pinned a message|turned on disappearing|security code changed)\b/i.test(
      sender,
    )
  ) {
    return null;
  }

  return { sender, text };
}

function isMediaOrDeleted(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  return MEDIA_OR_DELETED_PATTERNS.some((re) => re.test(trimmed));
}

export function computeMessageId(
  date: string,
  time: string,
  sender: string,
  text: string,
): string {
  return crypto
    .createHash("sha256")
    .update(`${date}|${time}|${sender}|${text}`)
    .digest("hex")
    .slice(0, 16);
}

interface RawEntry {
  rawDate: string;
  rawTime: string;
  sender: string;
  lines: string[];
}

export type DateOrderOption = "auto" | "DD/MM" | "MM/DD";

export function parseWhatsAppChat(
  content: string,
  dateOrderOption: DateOrderOption = "auto",
): ParseResult {
  const rawLines = content.split(/\n/);
  const entries: RawEntry[] = [];
  let current: RawEntry | null = null;
  let droppedSystemLines = 0;
  let droppedMediaOrDeleted = 0;

  for (const rawLine of rawLines) {
    const line = cleanLine(rawLine);
    const header = matchHeader(line);

    if (header) {
      const split = splitSenderAndText(header.rest);
      if (!split) {
        droppedSystemLines++;
        current = null;
        continue;
      }
      current = {
        rawDate: header.rawDate,
        rawTime: header.rawTime,
        sender: split.sender,
        lines: [split.text],
      };
      entries.push(current);
    } else if (current) {
      current.lines.push(line);
    } else if (line.trim().length > 0) {
      droppedSystemLines++;
    }
  }

  const dateOrder =
    dateOrderOption === "DD/MM" || dateOrderOption === "MM/DD"
      ? dateOrderOption
      : detectDateOrder(entries.map((e) => e.rawDate));
  const seenIds = new Set<string>();
  const messages: ParsedMessage[] = [];
  let duplicatesRemoved = 0;

  for (const entry of entries) {
    const text = entry.lines
      .join("\n")
      .replace(EDITED_MARKER_RE, " ")
      .replace(/[ \t]+\n/g, "\n")
      .trim();

    if (isMediaOrDeleted(text)) {
      droppedMediaOrDeleted++;
      continue;
    }

    const date = normalizeDate(entry.rawDate, dateOrder);
    const time = normalizeTime(entry.rawTime);
    const id = computeMessageId(date, time, entry.sender, text);

    if (seenIds.has(id)) {
      duplicatesRemoved++;
      continue;
    }
    seenIds.add(id);

    messages.push({
      id,
      date,
      time,
      rawDate: entry.rawDate,
      rawTime: entry.rawTime,
      sender: entry.sender,
      text,
    });
  }

  return {
    messages,
    dateOrder,
    droppedSystemLines,
    droppedMediaOrDeleted,
    duplicatesRemoved,
  };
}
