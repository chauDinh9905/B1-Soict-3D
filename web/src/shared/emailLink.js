/** Chỉ chấp nhận đúng một token trong hash, không đưa token vào URL request. */
export function parseEmailLink(hash) {
  const match = /^#(verify|reset)=([A-Za-z0-9_-]{20,100})$/.exec(hash);
  return match ? { kind: match[1], token: match[2] } : null;
}
