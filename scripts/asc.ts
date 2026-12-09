// Minimal App Store Connect API client.
//
// Credentials stay on disk and are only read here, never printed:
//   ~/.appstoreconnect/hive.env              ASC_KEY_ID=..., ASC_ISSUER_ID=...
//   ~/.appstoreconnect/private_keys/AuthKey_<ASC_KEY_ID>.p8
// Override the folder with ASC_DIR, or set ASC_KEY_ID / ASC_ISSUER_ID / ASC_KEY_PATH directly.

import { createPrivateKey, createSign } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const API = 'https://api.appstoreconnect.apple.com/v1';

function loadCredentials() {
  const dir = process.env.ASC_DIR ?? join(homedir(), '.appstoreconnect');
  const envFile = join(dir, 'hive.env');
  const fileVars: Record<string, string> = {};
  if (existsSync(envFile)) {
    for (const line of readFileSync(envFile, 'utf8').split('\n')) {
      const m = line.match(/^\s*(?:export\s+)?([A-Z_]+)\s*=\s*"?([^"\n]*)"?\s*$/);
      if (m) fileVars[m[1]] = m[2].trim();
    }
  }
  const keyId = process.env.ASC_KEY_ID ?? fileVars.ASC_KEY_ID;
  const issuerId = process.env.ASC_ISSUER_ID ?? fileVars.ASC_ISSUER_ID;
  if (!keyId || !issuerId) throw new Error(`ASC_KEY_ID / ASC_ISSUER_ID not found (looked in env and ${envFile})`);
  const keyPath = process.env.ASC_KEY_PATH ?? join(dir, 'private_keys', `AuthKey_${keyId}.p8`);
  if (!existsSync(keyPath)) throw new Error(`Private key not found at ${keyPath}`);
  return { keyId, issuerId, key: createPrivateKey(readFileSync(keyPath)) };
}

const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64url');

let cached: { token: string; exp: number } | null = null;
function token(): string {
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.exp - 60 > now) return cached.token;
  const { keyId, issuerId, key } = loadCredentials();
  const exp = now + 15 * 60;
  const header = b64url(JSON.stringify({ alg: 'ES256', kid: keyId, typ: 'JWT' }));
  const payload = b64url(JSON.stringify({ iss: issuerId, iat: now, exp, aud: 'appstoreconnect-v1' }));
  const signer = createSign('SHA256');
  signer.update(`${header}.${payload}`);
  const sig = signer.sign({ key, dsaEncoding: 'ieee-p1363' });
  cached = { token: `${header}.${payload}.${b64url(sig)}`, exp };
  return cached.token;
}

export async function asc<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  const url = path.startsWith('http') ? path : `${API}${path}`;
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token()}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`${method} ${path} -> ${res.status}: ${text}`);
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

/** GET every page of a list endpoint. */
export async function ascAll<T = any>(path: string): Promise<T[]> {
  const out: T[] = [];
  let next: string | undefined = path;
  while (next) {
    const page: any = await asc('GET', next);
    out.push(...page.data);
    next = page.links?.next;
  }
  return out;
}
