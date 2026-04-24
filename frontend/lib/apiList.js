/**
 * Normalizes list API responses: either a legacy array or { data: [...] }.
 */
export function asApiList(payload) {
  if (payload == null) return [];
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload.data)) return payload.data;
  return [];
}
