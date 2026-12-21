import crypto from "crypto";
import fs from "fs";
import path from "path";

const CACHE_DIR = path.join(process.cwd(), "data", "cache");

export function sha256(input: string): string {
  return crypto.createHash("sha256").update(input).digest("hex");
}

function cachePath(namespace: string, key: string): string {
  const safeNs = namespace.replace(/[^a-z0-9_-]/gi, "_");
  const hash = sha256(key);
  return path.join(CACHE_DIR, safeNs, `${hash}.json`);
}

export function readCache<T>(namespace: string, key: string): T | null {
  const file = cachePath(namespace, key);
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, "utf-8")) as T;
  } catch {
    return null;
  }
}

export function writeCache<T>(namespace: string, key: string, value: T): void {
  const file = cachePath(namespace, key);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2), "utf-8");
}
