export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers },
  })
}

/** Longest topic id any route accepts. */
export const MAX_TOPIC_ID = 40

/** Ids the browser makes for sessions and reviews. */
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function bad(message: string): never {
  throw new HttpError(400, message)
}

/** Big enough for a long session's turns; keeps one save inside D1's per-value limit. */
const MAX_BODY_BYTES = 1_000_000

/**
 * Refuses writes another site started. The session cookie's SameSite=Lax already holds back cross-site posts;
 * this also refuses requests from a sibling subdomain, which counts as the same site.
 */
export function assertSameOrigin(request: Request, url: URL): void {
  if (request.headers.get('sec-fetch-site') === 'cross-site') throw new HttpError(403, 'Cross-site requests are not allowed')
  const origin = request.headers.get('origin')
  if (origin !== null && origin !== url.origin) throw new HttpError(403, 'Cross-origin requests are not allowed')
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  // A JSON content type forces a CORS preflight, so a form or text/plain post from another site can't get here.
  const type = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  if (type !== 'application/json') throw new HttpError(415, 'Content-Type must be application/json')
  const bytes = await request.arrayBuffer()
  if (bytes.byteLength > MAX_BODY_BYTES) throw new HttpError(413, 'Body is too large')
  let body: unknown
  try {
    body = JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    bad('Body must be JSON')
  }
  if (!isRecord(body)) bad('Body must be a JSON object')
  return body
}

export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

export function oneOf<T extends string>(v: unknown, options: readonly T[], field: string): T {
  if (typeof v !== 'string' || !options.includes(v as T)) bad(`${field} must be one of ${options.join(', ')}`)
  return v as T
}

export function str(v: unknown, field: string, max: number, min = 1): string {
  if (typeof v !== 'string') bad(`${field} must be a string`)
  if (v.length < min) bad(`${field} must not be empty`)
  if (v.length > max) bad(`${field} must be at most ${max} characters`)
  return v
}

export function optStr(v: unknown, field: string, max: number): string | null {
  return v === undefined || v === null ? null : str(v, field, max, 0)
}

export function list(v: unknown, field: string, max: number): unknown[] {
  if (!Array.isArray(v)) bad(`${field} must be an array`)
  if (v.length > max) bad(`${field} must have at most ${max} items`)
  return v
}

/** Normalises to ISO so stored timestamps sort and parse the same way. */
export function isoDate(v: unknown, field: string): string {
  const t = typeof v === 'string' && v.length <= 40 ? Date.parse(v) : NaN
  if (Number.isNaN(t)) bad(`${field} must be an ISO date`)
  return new Date(t).toISOString()
}
