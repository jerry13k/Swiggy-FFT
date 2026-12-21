import { loadEnvConfig } from "@next/env";
import { GoogleGenAI } from "@google/genai";

loadEnvConfig(process.cwd());

async function main() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    console.error("GEMINI_API_KEY is missing in .env.local.");
    process.exit(1);
  }
  const ai = new GoogleGenAI({ apiKey });
  const pager = await ai.models.list();
  const names: string[] = [];
  for await (const model of pager) {
    if (model.name) names.push(model.name);
  }
  names.sort();
  console.log(`Available Gemini models (${names.length}):`);
  for (const name of names) {
    console.log(`  - ${name}`);
  }
}

main().catch((err) => {
  console.error("Failed to list models:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
