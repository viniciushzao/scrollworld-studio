/**
 * IPv4 & IPv6 CIDR Range Validation for SSRF Protection
 *
 * Implements:
 * 1. Strict RFC private, link-local, loopback, and reserved IPv4 validation
 * 2. IPv6 normalization & blocking (NAT64, 6to4, Teredo, ULA, link-local, IPv4-mapped/compatible)
 */

export interface IPRange {
  start: number;
  end: number;
  name: string;
}

function ipToUint(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let uint = 0;
  for (const part of parts) {
    const num = Number(part);
    if (isNaN(num) || num < 0 || num > 255 || (part.length > 1 && part.startsWith("0"))) return null;
    uint = (uint << 8) | num;
  }
  return uint >>> 0;
}

function cidrToRange(ip: string, prefixLen: number, name: string): IPRange {
  const base = ipToUint(ip)!;
  const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0;
  const start = (base & mask) >>> 0;
  const end = (start | ~mask) >>> 0;
  return { start, end, name };
}

export const BLOCKED_IPV4_RANGES: IPRange[] = [
  cidrToRange("0.0.0.0", 8, "Current Network (RFC 1122)"),
  cidrToRange("10.0.0.0", 8, "Private Network RFC 1918"),
  cidrToRange("100.64.0.0", 10, "Shared Address Space RFC 6598"),
  cidrToRange("127.0.0.0", 8, "Loopback RFC 1122"),
  cidrToRange("169.254.0.0", 16, "Link-Local / Cloud Metadata RFC 3927"),
  cidrToRange("172.16.0.0", 12, "Private Network RFC 1918"),
  cidrToRange("192.0.0.0", 24, "IETF Protocol Assignments RFC 6890"),
  cidrToRange("192.0.2.0", 24, "TEST-NET-1 RFC 5737"),
  cidrToRange("192.88.99.0", 24, "6to4 Relay Anycast RFC 7526"),
  cidrToRange("192.168.0.0", 16, "Private Network RFC 1918"),
  cidrToRange("198.18.0.0", 15, "Benchmark Tests RFC 2544"),
  cidrToRange("198.51.100.0", 24, "TEST-NET-2 RFC 5737"),
  cidrToRange("203.0.113.0", 24, "TEST-NET-3 RFC 5737"),
  cidrToRange("224.0.0.0", 4, "Multicast RFC 5771"),
  cidrToRange("240.0.0.0", 4, "Reserved RFC 1112"),
  cidrToRange("255.255.255.255", 32, "Broadcast RFC 919"),
];

export function isBlockedIPv4(ip: string): boolean {
  const uint = ipToUint(ip);
  if (uint === null) return true;
  for (const range of BLOCKED_IPV4_RANGES) {
    if (uint >= range.start && uint <= range.end) return true;
  }
  return false;
}

/**
 * Expands an IPv6 address string into 8 16-bit numeric hextets.
 * Handles embedded dotted-quad IPv4 notation (e.g. ::127.0.0.1, ::ffff:192.168.1.1).
 */
export function parseIPv6Hextets(ip: string): number[] | null {
  let clean = ip.toLowerCase().trim().replace(/^\[|\]$/g, "");
  const zoneIndex = clean.indexOf("%");
  if (zoneIndex !== -1) clean = clean.substring(0, zoneIndex);

  const lastColon = clean.lastIndexOf(":");
  if (lastColon !== -1) {
    const potentialV4 = clean.substring(lastColon + 1);
    if (potentialV4.includes(".")) {
      const v4Parts = potentialV4.split(".");
      if (v4Parts.length === 4) {
        const [n0, n1, n2, n3] = v4Parts.map(Number);
        if ([n0, n1, n2, n3].some((n) => isNaN(n) || n < 0 || n > 255)) return null;
        clean = `${clean.substring(0, lastColon)}:${((n0 << 8) | n1).toString(16)}:${((n2 << 8) | n3).toString(16)}`;
      }
    }
  }

  const parts = clean.split("::");
  if (parts.length > 2) return null;

  let hextetStrings: string[] = [];
  if (parts.length === 2) {
    const left = parts[0] ? parts[0].split(":").filter(Boolean) : [];
    const right = parts[1] ? parts[1].split(":").filter(Boolean) : [];
    const missing = 8 - (left.length + right.length);
    if (missing < 0) return null;
    hextetStrings = [...left, ...new Array(missing).fill("0"), ...right];
  } else {
    hextetStrings = clean.split(":");
  }

  if (hextetStrings.length !== 8) return null;
  const hextets: number[] = [];
  for (const h of hextetStrings) {
    if (!/^[0-9a-f]{1,4}$/i.test(h)) return null;
    hextets.push(parseInt(h, 16));
  }
  return hextets;
}

/**
 * Validates whether an IPv6 address represents private, loopback, multicast,
 * documentation, NAT64, 6to4, Teredo, or IPv4-compatible/mapped internal address.
 */
export function isBlockedIPv6(ip: string): boolean {
  const hextets = parseIPv6Hextets(ip);
  if (!hextets) return true;

  const [h0, h1, h2, h3, h4, h5, h6, h7] = hextets;
  // 1. Unspecified (::) or 2. Loopback (::1)
  if (hextets.every((h) => h === 0)) return true;
  if (h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0 && h6 === 0 && h7 === 1) return true;
  // 3. ULA (fc00::/7) | 4. Link-Local (fe80::/10) | 5. Multicast (ff00::/8)
  if ((h0 & 0xfe00) === 0xfc00 || (h0 & 0xffc0) === 0xfe80 || (h0 & 0xff00) === 0xff00) return true;
  // 6. Documentation (2001:db8::/32) | 7. 6to4 (2002::/16) | 8. Teredo (2001:0000::/32)
  if ((h0 === 0x2001 && h1 === 0x0db8) || h0 === 0x2002 || (h0 === 0x2001 && h1 === 0x0000)) return true;
  // 9. NAT64 Well-Known Prefix (64:ff9b::/96)
  if (h0 === 0x0064 && h1 === 0xff9b && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0) return true;

  // 10. IPv4-mapped (::ffff:0:0/96) & IPv4-compatible (::/96)
  const isV4Mapped = h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0xffff;
  const isV4Compat = h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0;
  if (isV4Mapped || isV4Compat) {
    const v4 = `${(h6 >> 8) & 0xff}.${h6 & 0xff}.${(h7 >> 8) & 0xff}.${h7 & 0xff}`;
    return isBlockedIPv4(v4);
  }

  return false;
}

export function isBlockedIp(ip: string): boolean {
  return ip.includes(":") ? isBlockedIPv6(ip) : isBlockedIPv4(ip);
}
