import { z } from "zod";
import type { SwiggyMode } from "./types";

export const DEFAULT_MAP_STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";
export const DEFAULT_CITY_CENTER_LAT = 22.8046;
export const DEFAULT_CITY_CENTER_LNG = 86.2029;
export const DEFAULT_ORS_BASE_URL = "https://api.heigit.org/openrouteservice";
export const DEFAULT_OLLAMA_BASE_URL = "http://localhost:11434";

// Bounding box for Jamshedpur, India (East Singhbhum urban area)
export const JAMSHEDPUR_BBOX = {
  minLng: 86.05,
  minLat: 22.70,
  maxLng: 86.35,
  maxLat: 22.90,
} as const;

const numberFromEnv = (fallback: number) =>
  z.preprocess(
    (v) => (v === undefined || v === "" ? fallback : Number(v)),
    z.number().finite(),
  );

const boolFromEnv = (fallback: boolean) =>
  z.preprocess((v) => {
    if (v === undefined || v === "") return fallback;
    if (typeof v === "boolean") return v;
    const lower = String(v).trim().toLowerCase();
    return lower === "true" || lower === "1" || lower === "yes";
  }, z.boolean());

const nonEmptyOrUndef = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z.string().trim().min(1).optional(),
);

export const publicConfigSchema = z.object({
  mapStyleUrl: z.preprocess(
    (v) => (typeof v === "string" && v.trim() !== "" ? v.trim() : DEFAULT_MAP_STYLE_URL),
    z.string().url(),
  ),
  cityCenterLat: numberFromEnv(DEFAULT_CITY_CENTER_LAT),
  cityCenterLng: numberFromEnv(DEFAULT_CITY_CENTER_LNG),
});

export function getPublicConfig() {
  return publicConfigSchema.parse({
    mapStyleUrl: process.env.NEXT_PUBLIC_MAP_STYLE_URL,
    cityCenterLat: process.env.CITY_CENTER_LAT,
    cityCenterLng: process.env.CITY_CENTER_LNG,
  });
}

export const runtimeServerEnvSchema = z.object({
  anonymizeMembers: boolFromEnv(true),
  swiggyMode: z.preprocess(
    (v) => {
      const s = typeof v === "string" ? v.trim().toLowerCase() : "";
      if (s === "snapshot" || s === "live" || s === "mock") return s;
      return "mock";
    },
    z.enum(["mock", "snapshot", "live"]),
  ) as z.ZodType<SwiggyMode>,
  cityCenterLat: numberFromEnv(DEFAULT_CITY_CENTER_LAT),
  cityCenterLng: numberFromEnv(DEFAULT_CITY_CENTER_LNG),
  orsBaseUrl: z.preprocess(
    (v) => (typeof v === "string" && v.trim() !== "" ? v.trim().replace(/\/+$/, "") : DEFAULT_ORS_BASE_URL),
    z.string().url(),
  ),
  hasOrsKey: z.boolean(),
});

export function getRuntimeServerEnv() {
  const orsKey = process.env.ORS_API_KEY?.trim();
  return runtimeServerEnvSchema.parse({
    anonymizeMembers: process.env.ANONYMIZE_MEMBERS,
    swiggyMode: process.env.SWIGGY_MODE,
    cityCenterLat: process.env.CITY_CENTER_LAT,
    cityCenterLng: process.env.CITY_CENTER_LNG,
    orsBaseUrl: process.env.ORS_BASE_URL,
    hasOrsKey: Boolean(orsKey),
  });
}

export class EnvConfigError extends Error {
  constructor(
    public readonly variable: string,
    message: string,
  ) {
    super(message);
    this.name = "EnvConfigError";
  }
}

export function requireOrsEnv(): { apiKey: string; baseUrl: string } {
  const apiKey = process.env.ORS_API_KEY?.trim();
  if (!apiKey) {
    throw new EnvConfigError(
      "ORS_API_KEY",
      "ORS_API_KEY is missing. Add it to .env.local (get a free key at account.heigit.org) and restart the dev server.",
    );
  }
  const rawBase = process.env.ORS_BASE_URL?.trim();
  const baseUrl = (rawBase || DEFAULT_ORS_BASE_URL).replace(/\/+$/, "");
  const parsedUrl = z.string().url().safeParse(baseUrl);
  if (!parsedUrl.success) {
    throw new EnvConfigError(
      "ORS_BASE_URL",
      "ORS_BASE_URL is invalid. Set a valid URL in .env.local and restart the dev server.",
    );
  }
  return { apiKey, baseUrl: parsedUrl.data };
}

export const llmEnvSchema = z.object({
  llmProvider: z.enum(["gemini", "ollama"]),
  geminiApiKey: nonEmptyOrUndef,
  geminiModel: nonEmptyOrUndef,
  ollamaBaseUrl: z.string().url(),
  ollamaModel: nonEmptyOrUndef,
});

export type LlmEnv = z.infer<typeof llmEnvSchema>;

export function requireLlmEnv(): LlmEnv {
  const rawProvider = (process.env.LLM_PROVIDER?.trim() || "gemini").toLowerCase();
  if (rawProvider !== "gemini" && rawProvider !== "ollama") {
    throw new EnvConfigError(
      "LLM_PROVIDER",
      'LLM_PROVIDER must be "gemini" or "ollama". Update .env.local and try again.',
    );
  }

  if (rawProvider === "gemini") {
    const geminiApiKey = process.env.GEMINI_API_KEY?.trim();
    if (!geminiApiKey) {
      throw new EnvConfigError(
        "GEMINI_API_KEY",
        "GEMINI_API_KEY is missing. Add it to .env.local (from Google AI Studio) or set LLM_PROVIDER=ollama.",
      );
    }
    const geminiModel = process.env.GEMINI_MODEL?.trim();
    if (!geminiModel) {
      throw new EnvConfigError(
        "GEMINI_MODEL",
        'GEMINI_MODEL is missing. Read https://ai.google.dev/gemini-api/docs/pricing, pick a current Flash-class model marked "Free of charge", and add GEMINI_MODEL to .env.local.',
      );
    }
    return llmEnvSchema.parse({
      llmProvider: "gemini",
      geminiApiKey,
      geminiModel,
      ollamaBaseUrl: process.env.OLLAMA_BASE_URL?.trim() || DEFAULT_OLLAMA_BASE_URL,
      ollamaModel: process.env.OLLAMA_MODEL,
    });
  }

  const ollamaModel = process.env.OLLAMA_MODEL?.trim();
  if (!ollamaModel) {
    throw new EnvConfigError(
      "OLLAMA_MODEL",
      "OLLAMA_MODEL is missing (required when LLM_PROVIDER=ollama). Add it to .env.local.",
    );
  }

  return llmEnvSchema.parse({
    llmProvider: "ollama",
    geminiApiKey: process.env.GEMINI_API_KEY,
    geminiModel: process.env.GEMINI_MODEL,
    ollamaBaseUrl: (process.env.OLLAMA_BASE_URL?.trim() || DEFAULT_OLLAMA_BASE_URL).replace(/\/+$/, ""),
    ollamaModel,
  });
}

export const ingestEnvSchema = llmEnvSchema.extend({
  nominatimUserAgent: z.string().trim().min(1),
  anonymizeMembers: boolFromEnv(true),
  dateOrder: z.enum(["auto", "DD/MM", "MM/DD"]).default("auto"),
  cityCenterLat: numberFromEnv(DEFAULT_CITY_CENTER_LAT),
  cityCenterLng: numberFromEnv(DEFAULT_CITY_CENTER_LNG),
});

export type IngestEnv = z.infer<typeof ingestEnvSchema>;

export function requireIngestEnv(): IngestEnv {
  const llm = requireLlmEnv();

  const nominatimUserAgent = process.env.NOMINATIM_USER_AGENT?.trim();
  if (!nominatimUserAgent) {
    throw new EnvConfigError(
      "NOMINATIM_USER_AGENT",
      "NOMINATIM_USER_AGENT is missing. Add a descriptive value with your contact email (e.g. 'FEXI-Map/0.1 (you@example.com)') to .env.local.",
    );
  }

  const rawDateOrder = (process.env.DATE_ORDER?.trim() || "auto").toUpperCase();
  const dateOrder =
    rawDateOrder === "DD/MM" || rawDateOrder === "MM/DD" ? rawDateOrder : "auto";

  return ingestEnvSchema.parse({
    ...llm,
    nominatimUserAgent,
    anonymizeMembers: process.env.ANONYMIZE_MEMBERS,
    dateOrder,
    cityCenterLat: process.env.CITY_CENTER_LAT,
    cityCenterLng: process.env.CITY_CENTER_LNG,
  });
}
