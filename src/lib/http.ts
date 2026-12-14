// JSON response helpers for Route Handlers.

/** A JSON response that must not be cached by browsers or proxies. */
export function jsonNoStore(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

/** 401 with no data. */
export function unauthorized(): Response {
  return jsonNoStore({ error: 'unauthorized' }, 401);
}
