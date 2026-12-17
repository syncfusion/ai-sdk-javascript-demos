// Browser stand-in for node:crypto. Only the calls the AI SDK makes on the browser path are supported.
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';
export function randomUUID() {
  return globalThis.crypto.randomUUID();
}
export function createHash(algorithm) {
  if (algorithm !== 'sha256')
    throw new Error(`node:crypto createHash('${algorithm}') is not available in the browser build.`);
  const hash = sha256.create();
  const api = {
    update(data) {
      hash.update(utf8ToBytes(data));
      return api;
    },
    digest(encoding) {
      if (encoding !== 'hex')
        throw new Error('node:crypto digest() without "hex" is not available in the browser build.');
      return bytesToHex(hash.digest());
    }
  };
  return api;
}
export function createHmac() {
  throw new Error('node:crypto createHmac is not available in the browser build.');
}
/** Random bytes with a Node-style `toString('hex')`, for the guardrails' injection-shield nonce. */
export function randomBytes(size) {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(size));
  return { toString: () => bytesToHex(bytes) };
}
