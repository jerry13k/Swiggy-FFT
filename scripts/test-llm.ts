import { loadEnvConfig } from "@next/env";
import { Type } from "@google/genai";
import { z } from "zod";

// Load .env.local explicitly without printing any secret values
loadEnvConfig(process.cwd());

import { EnvConfigError, requireLlmEnv } from "../lib/env";
import { createLlmProvider } from "../lib/llm/provider";

const okSchema = z.object({ ok: z.boolean() });

async function main() {
  let env;
  try {
    env = requireLlmEnv();
  } catch (err) {
    if (err instanceof EnvConfigError) {
      console.log(`FAILURE | model: (unset) | error: ${err.message}`);
      process.exit(1);
    }
    throw err;
  }

  const provider = createLlmProvider(env);
  try {
    const result = await provider.generateJson({
      systemPrompt: "Return a JSON object matching the schema.",
      userPrompt: 'Return JSON {"ok": true}',
      zodSchema: okSchema,
      geminiSchema: {
        type: Type.OBJECT,
        properties: { ok: { type: Type.BOOLEAN } },
        required: ["ok"],
      },
    });
    if (result.ok) {
      console.log(`SUCCESS | provider: ${provider.name} | model: ${provider.model}`);
      process.exit(0);
    }
    console.log(`FAILURE | provider: ${provider.name} | model: ${provider.model} | error: Expected ok=true`);
    process.exit(1);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.log(`FAILURE | provider: ${provider.name} | model: ${provider.model} | error: ${msg}`);
    process.exit(1);
  }
}

main();
