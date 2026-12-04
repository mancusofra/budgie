import { gcm } from '@noble/ciphers/aes';
import { hkdf } from '@noble/hashes/hkdf';
import { sha256 } from '@noble/hashes/sha2';
import * as ExpoCrypto from 'expo-crypto';

/**
 * End-to-end encryption of the sync. Everything is derived from the sync
 * code, generated on the first device and never sent anywhere:
 * - the access token for the server (the server only keeps its SHA-256);
 * - the AES-256-GCM key that encrypts every change and snapshot.
 * Pure JavaScript (noble, audited): works the same on iOS, Android, web, tests.
 */

const CODE_BYTES = 20; // 160 bits
const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base32: no I, L, O, U

export function randomBytes(length: number): Uint8Array {
  const webCrypto = globalThis.crypto as Crypto | undefined;
  if (webCrypto?.getRandomValues) return webCrypto.getRandomValues(new Uint8Array(length));
  return ExpoCrypto.getRandomBytes(length);
}

/** A new sync code: 32 characters in groups of 4, e.g. "K7Q2-M9PX-…". */
export function generateSyncCode(): string {
  const bytes = randomBytes(CODE_BYTES);
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += CODE_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return out.match(/.{1,4}/g)!.join('-');
}

/** The code as typed (any case, spaces, dashes, O/I/L read as 0/1); null if invalid. */
export function normalizeSyncCode(input: string): string | null {
  const clean = input.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (clean.length !== 32 || [...clean].some((c) => !CODE_ALPHABET.includes(c))) return null;
  return clean.match(/.{4}/g)!.join('-');
}

export type SyncKeys = { token: string; key: Uint8Array };

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const SALT = encoder.encode('budgie-sync-v1');

export function deriveKeys(code: string): SyncKeys {
  const normalized = normalizeSyncCode(code);
  if (!normalized) throw new Error('Invalid sync code');
  const ikm = encoder.encode(normalized);
  const token = base64url(hkdf(sha256, ikm, SALT, 'auth', 32));
  const key = hkdf(sha256, ikm, SALT, 'encrypt', 32);
  return { token, key };
}

/**
 * Encrypts text; `context` (e.g. the change's timestamp) is authenticated but
 * not secret: a blob moved to another change fails to decrypt.
 */
export function encrypt(key: Uint8Array, text: string, context = ''): string {
  const nonce = randomBytes(12);
  const sealed = gcm(key, nonce, encoder.encode(context)).encrypt(encoder.encode(text));
  const out = new Uint8Array(nonce.length + sealed.length);
  out.set(nonce);
  out.set(sealed, nonce.length);
  return base64url(out);
}

export class DecryptError extends Error {
  name = 'DecryptError';
}

export function decrypt(key: Uint8Array, blob: string, context = ''): string {
  try {
    const bytes = fromBase64url(blob);
    const opened = gcm(key, bytes.slice(0, 12), encoder.encode(context)).decrypt(bytes.slice(12));
    return decoder.decode(opened);
  } catch {
    throw new DecryptError('The data cannot be decrypted with this sync code');
  }
}

// --- base64url (no dependency on btoa/atob) -----------------------------------

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export function base64url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63];
    if (i + 1 < bytes.length) out += B64[(n >> 6) & 63];
    if (i + 2 < bytes.length) out += B64[n & 63];
  }
  return out;
}

export function fromBase64url(text: string): Uint8Array {
  const out = new Uint8Array(Math.floor((text.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < text.length; i += 4) {
    const n =
      (B64.indexOf(text[i]) << 18) |
      (B64.indexOf(text[i + 1]) << 12) |
      ((i + 2 < text.length ? B64.indexOf(text[i + 2]) : 0) << 6) |
      (i + 3 < text.length ? B64.indexOf(text[i + 3]) : 0);
    out[o++] = (n >> 16) & 255;
    if (i + 2 < text.length) out[o++] = (n >> 8) & 255;
    if (i + 3 < text.length) out[o++] = n & 255;
  }
  return out.slice(0, o);
}
