// Only consume the gateway's single forwarded address. Missing and malformed
// addresses share one fallback bucket, never a bucket per arbitrary string.
export function guestNetwork(remoteIp: string | null): string {
  const raw = remoteIp?.trim();
  if (!raw) return 'unknown';
  const host = raw.match(/^\[([a-fA-F0-9:.]+)\](?::\d{1,5})?$/)?.[1] ?? raw;
  const v4 = host.match(/^(\d{1,3}(?:\.\d{1,3}){3})(?::\d{1,5})?$/);
  if (v4) {
    const bytes = v4[1].split('.').map(Number);
    return bytes.every(b => b <= 255) ? bytes.join('.') : 'unknown';
  }
  if (!host.includes(':') || !/^[a-fA-F0-9:.]+$/.test(host)) return 'unknown';
  try {
    // URL validates the literal and canonicalizes embedded IPv4 to hex.
    const canonical = new URL(`http://[${host}]/`).hostname.slice(1, -1);
    const [head, tail] = canonical.split('::');
    const left = head ? head.split(':') : [];
    const right = tail ? tail.split(':') : [];
    const words = [...left, ...Array(8 - left.length - right.length).fill('0'), ...right];
    if (words.slice(0, 6).join(':') === '0:0:0:0:0:ffff') {
      return words.slice(6).flatMap(word => {
        const n = parseInt(word, 16);
        return [n >>> 8, n & 255];
      }).join('.');
    }
    return words.slice(0, 4).join(':') + '::/64';
  } catch {
    return 'unknown';
  }
}
