// Generation of a strong SYNC_SECRET (design 14.4). Pure; runs in the browser, so the value is
// never sent to the server.

/** Number of random bytes in a generated secret: 32 bytes give 43 base64url characters. */
const SECRET_BYTES = 32;

type GetRandomValues = (array: Uint8Array) => Uint8Array;

/** Returns 32 random bytes as base64url without padding (43 characters). */
export function generateSyncSecret(
  getRandomValues: GetRandomValues = crypto.getRandomValues.bind(crypto),
): string {
  const bytes = getRandomValues(new Uint8Array(SECRET_BYTES));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
