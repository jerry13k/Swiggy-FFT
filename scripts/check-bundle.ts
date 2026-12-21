import fs from "fs";
import path from "path";

const STATIC_DIR = path.join(process.cwd(), ".next", "static");

const FORBIDDEN_PATTERNS = [
  "ORS_API_KEY",
  "GEMINI_API_KEY",
  "NOMINATIM_USER_AGENT",
  "SWIGGY_MCP_TOKEN",
  "@googlemaps/",
  "@react-google-maps",
  "maps.googleapis.com",
];

function walk(dir: string, files: string[] = []): string[] {
  if (!fs.existsSync(dir)) return files;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else if (/\.(js|mjs|css|html|json|txt)$/i.test(entry.name)) files.push(full);
  }
  return files;
}

const files = walk(STATIC_DIR);
if (files.length === 0) {
  console.error("No files found under .next/static. Run `npm run build` first.");
  process.exit(1);
}

const hits: Array<{ file: string; pattern: string }> = [];
for (const file of files) {
  const content = fs.readFileSync(file, "utf-8");
  for (const pattern of FORBIDDEN_PATTERNS) {
    if (content.includes(pattern)) {
      hits.push({ file: path.relative(process.cwd(), file), pattern });
    }
  }
}

if (hits.length > 0) {
  console.error("FAIL: Forbidden secret or Google Maps package reference found in client bundle:");
  for (const h of hits) console.error(`  - ${h.pattern} in ${h.file}`);
  process.exit(1);
}

console.log(`PASS: Scanned ${files.length} files under .next/static — zero secrets or Google Maps references.`);
