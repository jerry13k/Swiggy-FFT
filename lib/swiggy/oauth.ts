import crypto from "crypto";
import fs from "fs";
import http from "http";
import path from "path";
import { redactSecrets } from "./protocol";

const TOKENS_FILE = path.join(process.cwd(), "data", "private", "swiggy-tokens.json");
const OAUTH_BASE = "https://mcp.swiggy.com";

export interface StoredSwiggyTokens {
  access_token: string;
  refresh_token?: string;
  expires_at: number; // epoch ms
  client_id?: string;
  scope?: string;
}

export function loadStoredTokens(): StoredSwiggyTokens | null {
  if (!fs.existsSync(TOKENS_FILE)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(TOKENS_FILE, "utf-8")) as Partial<StoredSwiggyTokens>;
    if (raw.access_token && typeof raw.expires_at === "number") {
      return raw as StoredSwiggyTokens;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveStoredTokens(tokens: StoredSwiggyTokens): void {
  fs.mkdirSync(path.dirname(TOKENS_FILE), { recursive: true });
  fs.writeFileSync(TOKENS_FILE, JSON.stringify(tokens, null, 2), { encoding: "utf-8", mode: 0o600 });
}

export function isTokenFresh(tokens: StoredSwiggyTokens): boolean {
  // Proactively refresh when <= 60s remain (per authenticate.md)
  return tokens.expires_at - Date.now() > 60_000;
}

export async function refreshSwiggyToken(
  refreshToken: string,
  clientId?: string,
): Promise<StoredSwiggyTokens> {
  const res = await fetch(`${OAUTH_BASE}/auth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
  });

  if (!res.ok) {
    throw new Error(`Swiggy token refresh failed (HTTP ${res.status})`);
  }

  const data = (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
  };

  const updated: StoredSwiggyTokens = {
    access_token: data.access_token,
    refresh_token: data.refresh_token ?? refreshToken,
    expires_at: Date.now() + (data.expires_in ?? 2592000) * 1000,
    client_id: clientId,
    scope: data.scope,
  };
  saveStoredTokens(updated);
  return updated;
}

async function registerDynamicClient(redirectUri: string): Promise<string> {
  const res = await fetch(`${OAUTH_BASE}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_name: "FEXI Map Local Matcher",
      redirect_uris: [redirectUri],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    }),
  });
  if (!res.ok) {
    throw new Error(`Swiggy Dynamic Client Registration failed (HTTP ${res.status})`);
  }
  const data = (await res.json()) as { client_id?: string };
  if (!data.client_id) {
    throw new Error("DCR response did not include client_id");
  }
  return data.client_id;
}

/**
 * Interactive OAuth 2.1 + PKCE login flow for local CLI use only.
 * Opens a temporary localhost callback server, prints the authorize URL for the user,
 * exchanges the code, and saves tokens strictly in data/private/swiggy-tokens.json.
 * Never logs or prints token values.
 */
export async function runInteractiveSwiggyLogin(): Promise<StoredSwiggyTokens> {
  const port = 47821;
  const redirectUri = `http://127.0.0.1:${port}/callback`;
  const clientId = await registerDynamicClient(redirectUri);

  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto.createHash("sha256").update(codeVerifier).digest("base64url");
  const state = crypto.randomBytes(16).toString("base64url");

  const authUrl = new URL(`${OAUTH_BASE}/auth/authorize`);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("code_challenge", codeChallenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("scope", "mcp:tools");

  console.log("\n=== Swiggy MCP One-Time Browser Sign-In ===");
  console.log("Open this URL in your browser (Chrome/Edge recommended) and complete phone + OTP sign-in:");
  console.log(`\n  ${authUrl.toString()}\n`);
  console.log(`Waiting up to 10 minutes for callback on ${redirectUri} ...`);

  const code = await new Promise<string>((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const reqUrl = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
        console.log(`Callback request received: ${reqUrl.pathname}`);
        if (reqUrl.pathname !== "/callback") {
          res.writeHead(404);
          res.end("Not found");
          return;
        }
        const returnedState = reqUrl.searchParams.get("state");
        const returnedCode = reqUrl.searchParams.get("code");
        const oauthErr = reqUrl.searchParams.get("error");

        if (oauthErr) {
          res.writeHead(400, { "Content-Type": "text/html" });
          res.end("<h2>Sign-in failed. You can close this tab.</h2>");
          server.close();
          reject(new Error(`OAuth error: ${oauthErr}`));
          return;
        }
        if (returnedState !== state || !returnedCode) {
          res.writeHead(400, { "Content-Type": "text/html" });
          res.end("<h2>Invalid state or missing code. You can close this tab.</h2>");
          server.close();
          reject(new Error("OAuth callback state mismatch or missing code"));
          return;
        }

        res.writeHead(200, { "Content-Type": "text/html" });
        res.end("<h2>Swiggy sign-in complete! You can return to your terminal.</h2>");
        server.close();
        resolve(returnedCode);
      } catch (err) {
        server.close();
        reject(err);
      }
    });

    server.listen(port, "127.0.0.1");
    const timer = setTimeout(() => {
      server.close();
      reject(new Error("Timed out waiting for Swiggy browser sign-in"));
    }, 10 * 60_000);
    server.on("close", () => clearTimeout(timer));
  });

  const tokenRes = await fetch(`${OAUTH_BASE}/auth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "authorization_code",
      code,
      code_verifier: codeVerifier,
      redirect_uri: redirectUri,
      client_id: clientId,
    }),
  });

  if (!tokenRes.ok) {
    const errText = redactSecrets(await tokenRes.text());
    throw new Error(`Swiggy token exchange failed (HTTP ${tokenRes.status}): ${errText}`);
  }

  const data = (await tokenRes.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
  };

  const tokens: StoredSwiggyTokens = {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: Date.now() + (data.expires_in ?? 432000) * 1000,
    client_id: clientId,
    scope: data.scope,
  };
  saveStoredTokens(tokens);
  console.log("Swiggy tokens stored securely in data/private/swiggy-tokens.json (gitignored).");
  return tokens;
}

export async function getValidSwiggyAccessToken(): Promise<string | null> {
  const envToken = process.env.SWIGGY_MCP_TOKEN?.trim();
  if (envToken) return envToken;

  const stored = loadStoredTokens();
  if (!stored) return null;
  if (isTokenFresh(stored)) return stored.access_token;

  if (stored.refresh_token) {
    try {
      const refreshed = await refreshSwiggyToken(stored.refresh_token, stored.client_id);
      return refreshed.access_token;
    } catch {
      return null;
    }
  }
  return null;
}
