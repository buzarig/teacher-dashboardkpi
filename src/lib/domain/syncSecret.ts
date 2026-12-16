const SECRET_BYTES = 32;

type GetRandomValues = (array: Uint8Array) => Uint8Array;

export function generateSyncSecret(
  getRandomValues: GetRandomValues = crypto.getRandomValues.bind(crypto),
): string {
  const bytes = getRandomValues(new Uint8Array(SECRET_BYTES));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
