export function classifyResponse(response, data) {
  const busy = response.status === 503 && data?.code === 'BUSY';
  const retryHeader = response.headers.get('Retry-After');
  const retryAfter = retryHeader && /^\d+$/.test(retryHeader) ? Number(retryHeader) : undefined;
  return { ok: response.ok, status: response.status, data, ...(busy && { busy: true }), ...(retryAfter !== undefined && { retryAfter }) };
}
