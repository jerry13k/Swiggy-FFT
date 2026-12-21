import fs from "fs";
import path from "path";
import type { ParsedMessage } from "./parse";

export interface AliasMap {
  // original sender string -> stable alias like "M1", "M2", ...
  senderToAlias: Record<string, string>;
  nextIndex: number;
}

export interface SanitizedMessage {
  id: string;
  date: string;
  time: string;
  alias: string;
  text: string;
}

// Matches international/Indian phone numbers (+91 98765 43210, 9876543210, 98765-43210, etc.)
const PHONE_RE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,5}\)?[\s.-]?)?\d{5}[\s.-]?\d{5}\b/g;
// Matches URLs (http/https/www)
const URL_RE = /https?:\/\/\S+|www\.\S+/gi;
// Matches @mentions that may contain student roll numbers or names
const MENTION_TAG_RE = /@~?[A-Za-z0-9_.\s|]+?(?=\s{2,}|[,.!?\n]|$)/g;

/**
 * Strip phone numbers and URLs from text before sending to an LLM or publishing in reviews.
 */
export function redactText(text: string): string {
  return text
    .replace(URL_RE, "[link]")
    .replace(PHONE_RE, "[phone]")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .trim();
}

/**
 * Lightly clean @mentions of member names for LLM privacy while preserving readability.
 */
export function redactForLlm(text: string, knownSenders: Set<string>): string {
  let out = redactText(text);
  // Replace explicit @mentions matching known senders or roll-number tags
  out = out.replace(/@~?[A-Za-z][A-Za-z\s]{1,35}\s+(?:[BH]L?\d{4,6}|BI\d{5}|XLHR\d{2}|XLRI)/gi, "@[member]");
  out = out.replace(/@~?[A-Za-z0-9_]+/g, (match) => {
    const bare = match.slice(1).toLowerCase();
    if (knownSenders.has(bare)) return "@[member]";
    return match;
  });
  return out;
}

export function loadAliasMap(aliasFilePath: string): AliasMap {
  try {
    if (fs.existsSync(aliasFilePath)) {
      const raw = JSON.parse(fs.readFileSync(aliasFilePath, "utf-8")) as Partial<AliasMap>;
      if (raw && typeof raw.senderToAlias === "object" && raw.senderToAlias !== null) {
        const values = Object.values(raw.senderToAlias);
        const maxIdx = values.reduce((acc, v) => {
          const m = /^M(\d+)$/.exec(String(v));
          return m && m[1] ? Math.max(acc, Number(m[1])) : acc;
        }, 0);
        return {
          senderToAlias: raw.senderToAlias,
          nextIndex: Math.max(raw.nextIndex ?? 1, maxIdx + 1),
        };
      }
    }
  } catch {
    // Recreate cleanly if corrupt
  }
  return { senderToAlias: {}, nextIndex: 1 };
}

export function saveAliasMap(aliasFilePath: string, aliasMap: AliasMap): void {
  fs.mkdirSync(path.dirname(aliasFilePath), { recursive: true });
  fs.writeFileSync(aliasFilePath, JSON.stringify(aliasMap, null, 2), "utf-8");
}

export function sanitizeMessagesForLlm(
  messages: ParsedMessage[],
  aliasFilePath: string,
): { sanitized: SanitizedMessage[]; aliasMap: AliasMap } {
  const aliasMap = loadAliasMap(aliasFilePath);
  const knownSenders = new Set<string>();
  for (const m of messages) {
    knownSenders.add(m.sender.toLowerCase());
    const first = m.sender.split(/\s+/)[0]?.toLowerCase();
    if (first && first.length >= 3) knownSenders.add(first);
  }

  const sanitized: SanitizedMessage[] = messages.map((m) => {
    let alias = aliasMap.senderToAlias[m.sender];
    if (!alias) {
      alias = `M${aliasMap.nextIndex}`;
      aliasMap.nextIndex++;
      aliasMap.senderToAlias[m.sender] = alias;
    }
    return {
      id: m.id,
      date: m.date,
      time: m.time,
      alias,
      text: redactForLlm(m.text, knownSenders),
    };
  });

  saveAliasMap(aliasFilePath, aliasMap);
  return { sanitized, aliasMap };
}

/**
 * Format display label for a message sender in public reviews.
 * ANONYMIZE_MEMBERS=true -> "Member 1", "Member 2", ...
 * ANONYMIZE_MEMBERS=false -> first name only (still safe for phone-number senders -> "Member N").
 */
export function formatMemberDisplay(
  alias: string,
  aliasToSender: Map<string, string>,
  anonymize: boolean,
): string {
  const m = /^M(\d+)$/.exec(alias);
  const num = m?.[1] ?? alias;
  if (anonymize) return `Member ${num}`;

  const original = aliasToSender.get(alias) ?? "";
  if (!original || /^\+?\d/.test(original.trim())) {
    return `Member ${num}`;
  }
  const firstName = original.trim().split(/\s+/)[0];
  return firstName || `Member ${num}`;
}

export function sanitizeReviewQuote(rawText: string, maxLen = 200): string {
  const cleaned = redactText(rawText)
    .replace(/@\[member\]/g, "")
    .replace(/@~?[A-Za-z][A-Za-z\s]{1,35}\s+(?:[BH]L?\d{4,6}|BI\d{5}|XLHR\d{2}|XLRI)/gi, "")
    .replace(MENTION_TAG_RE, (m) => (m.includes(" ") ? m : ""))
    .replace(/\s+/g, " ")
    .trim();

  if (cleaned.length <= maxLen) return cleaned;
  return cleaned.slice(0, maxLen - 1).trimEnd() + "…";
}
