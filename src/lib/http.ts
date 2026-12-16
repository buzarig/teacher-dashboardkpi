export function jsonNoStore(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export function unauthorized(): Response {
  return jsonNoStore({ error: 'unauthorized' }, 401);
}
