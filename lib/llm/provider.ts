import { GoogleGenAI, ThinkingLevel, type Schema } from "@google/genai";
import { z } from "zod";

export interface LlmEnvConfig {
  llmProvider: "gemini" | "ollama";
  geminiApiKey?: string;
  geminiModel?: string;
  ollamaBaseUrl: string;
  ollamaModel?: string;
}

export interface LlmJsonRequest<T> {
  systemPrompt: string;
  userPrompt: string;
  zodSchema: z.ZodType<T, z.ZodTypeDef, unknown>;
  geminiSchema: Schema;
}

export interface LlmProvider {
  readonly name: "gemini" | "ollama";
  readonly model: string;
  generateJson<T>(req: LlmJsonRequest<T>): Promise<T>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableTransientError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { status?: number; code?: number; message?: string };
  if (e.status === 429 || e.code === 429 || e.status === 503 || e.code === 503) return true;
  if (
    typeof e.message === "string" &&
    /\b(429|503)\b|RESOURCE_EXHAUSTED|UNAVAILABLE|rate.?limit|high demand/i.test(e.message)
  ) {
    return true;
  }
  return false;
}

function extractRetryDelayMs(err: unknown, attempt: number): number {
  const base = Math.min(60_000, 4_000 * Math.pow(2, attempt));
  const jitter = Math.floor(Math.random() * 1_500);
  if (err && typeof err === "object") {
    const msg = String((err as { message?: string }).message ?? "");
    const m = /retry\s+in\s+(\d+(?:\.\d+)?)s/i.exec(msg);
    if (m && m[1]) {
      return Math.max(base, Math.ceil(Number(m[1]) * 1000) + 1000);
    }
  }
  return base + jitter;
}

function extractJsonString(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) return trimmed;
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fenced && fenced[1]) return fenced[1].trim();
  return trimmed;
}

export class GeminiProvider implements LlmProvider {
  readonly name = "gemini" as const;
  readonly model: string;
  private readonly ai: GoogleGenAI;

  constructor(apiKey: string, model: string) {
    this.model = model;
    this.ai = new GoogleGenAI({ apiKey });
  }

  async generateJson<T>(req: LlmJsonRequest<T>): Promise<T> {
    let lastError: unknown;

    for (let schemaAttempt = 0; schemaAttempt < 2; schemaAttempt++) {
      let rawText = "";

      for (let rateAttempt = 0; rateAttempt < 6; rateAttempt++) {
        try {
          const response = await this.ai.models.generateContent({
            model: this.model,
            contents:
              schemaAttempt === 0
                ? req.userPrompt
                : `${req.userPrompt}\n\nIMPORTANT: Your previous response failed schema validation (${String(lastError)}). Return strictly valid JSON matching the requested schema.`,
            config: {
              systemInstruction: req.systemPrompt,
              responseMimeType: "application/json",
              responseSchema: req.geminiSchema,
              thinkingConfig: {
                thinkingLevel: ThinkingLevel.LOW,
              },
            },
          });
          rawText = response.text ?? "";
          break;
        } catch (err) {
          lastError = err;
          if (isRetryableTransientError(err) && rateAttempt < 5) {
            const delay = extractRetryDelayMs(err, rateAttempt);
            console.warn(
              `\n[Gemini transient error] Backing off ${(delay / 1000).toFixed(1)}s (attempt ${rateAttempt + 1}/5)...`,
            );
            await sleep(delay);
            continue;
          }
          throw err;
        }
      }

      try {
        const parsedJson = JSON.parse(extractJsonString(rawText));
        return req.zodSchema.parse(parsedJson);
      } catch (err) {
        lastError = err;
        if (schemaAttempt === 0) {
          console.warn(`\n[Gemini] Schema validation failed, retrying once...`);
          continue;
        }
        throw new Error(`Gemini output failed schema validation after retry: ${String(err)}`);
      }
    }

    throw new Error(`Gemini request failed: ${String(lastError)}`);
  }
}

export class OllamaProvider implements LlmProvider {
  readonly name = "ollama" as const;
  readonly model: string;
  private readonly baseUrl: string;

  constructor(baseUrl: string, model: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.model = model;
  }

  async generateJson<T>(req: LlmJsonRequest<T>): Promise<T> {
    let lastError: unknown;

    for (let schemaAttempt = 0; schemaAttempt < 2; schemaAttempt++) {
      const res = await fetch(`${this.baseUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: this.model,
          stream: false,
          format: "json",
          options: { temperature: 0.1 },
          messages: [
            { role: "system", content: req.systemPrompt },
            {
              role: "user",
              content:
                schemaAttempt === 0
                  ? req.userPrompt
                  : `${req.userPrompt}\n\nPrevious JSON was invalid (${String(lastError)}). Return valid JSON strictly matching the schema.`,
            },
          ],
        }),
      });

      if (!res.ok) {
        throw new Error(`Ollama API error HTTP ${res.status}: ${await res.text()}`);
      }

      const data = (await res.json()) as { message?: { content?: string } };
      const rawText = data.message?.content ?? "";

      try {
        const parsedJson = JSON.parse(extractJsonString(rawText));
        return req.zodSchema.parse(parsedJson);
      } catch (err) {
        lastError = err;
        if (schemaAttempt === 0) continue;
        throw new Error(`Ollama output failed schema validation after retry: ${String(err)}`);
      }
    }

    throw new Error(`Ollama request failed: ${String(lastError)}`);
  }
}

export function createLlmProvider(env: LlmEnvConfig): LlmProvider {
  if (env.llmProvider === "gemini") {
    return new GeminiProvider(env.geminiApiKey!, env.geminiModel!);
  }
  return new OllamaProvider(env.ollamaBaseUrl, env.ollamaModel!);
}
