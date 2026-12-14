// Shared helpers for Bangladesh phone normalization, XSS-safe plain text, and fuzzy matching

const BANGLA_DIGIT_MAP: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

export function toAsciiDigits(input: string): string {
  return String(input || '').replace(/[০-৯]/g, (d) => BANGLA_DIGIT_MAP[d] ?? d);
}

/**
 * Normalizes Bangladeshi mobile phone numbers to canonical 01XXXXXXXXX (11 digits).
 * Accepts +8801..., 8801..., 01..., 1XXXXXXXXX with spaces/dashes.
 * Returns null if no valid phone digits exist.
 */
export function normalizeBdPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const ascii = toAsciiDigits(String(raw)).trim();
  const digits = ascii.replace(/\D/g, '');
  if (!digits) return null;

  if (digits.startsWith('8801') && digits.length === 13) {
    return '0' + digits.slice(3);
  }
  if (digits.startsWith('008801') && digits.length === 15) {
    return '0' + digits.slice(5);
  }
  if (digits.startsWith('01') && digits.length === 11) {
    return digits;
  }
  if (digits.startsWith('1') && digits.length === 10) {
    return '0' + digits;
  }
  // Fallback: keep cleaned digits if >= 7 chars so non-standard local numbers still normalize consistently
  return digits.length >= 7 ? digits : null;
}

/**
 * Strips angle brackets and control characters to keep user-supplied text plain and XSS-safe.
 */
export function sanitizePlainText(raw: string | null | undefined, maxLen = 500): string {
  if (raw === null || raw === undefined) return '';
  return String(raw)
    .replace(/[<>]/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function normalizeNameForMatch(raw: string | null | undefined): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/^(মোঃ|মো:|md\.?|mr\.?|ভাই|জনাব|brother)\s+/i, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isLikelySamePersonName(a: string, b: string): boolean {
  const na = normalizeNameForMatch(a);
  const nb = normalizeNameForMatch(b);
  if (!na || !nb || na.length < 3 || nb.length < 3) return false;
  if (na === nb) return true;

  // Token overlap for multi-word names (require >= 2 matching tokens or exact substring on >= 6 chars)
  const tokA = new Set(na.split(' ').filter((t) => t.length >= 2));
  const tokB = new Set(nb.split(' ').filter((t) => t.length >= 2));
  if (tokA.size >= 2 && tokB.size >= 2) {
    let common = 0;
    for (const t of tokA) if (tokB.has(t)) common++;
    if (common >= 2 && common / Math.max(tokA.size, tokB.size) >= 0.7) return true;
  }

  // Check simple edit distance <= 1 for single-token names of length >= 5
  if (Math.abs(na.length - nb.length) <= 1 && na.length >= 5 && nb.length >= 5) {
    let i = 0;
    let j = 0;
    let diffs = 0;
    while (i < na.length && j < nb.length) {
      if (na[i] === nb[j]) {
        i++;
        j++;
      } else {
        diffs++;
        if (diffs > 1) return false;
        if (na.length > nb.length) i++;
        else if (nb.length > na.length) j++;
        else {
          i++;
          j++;
        }
      }
    }
    if (i < na.length || j < nb.length) diffs++;
    return diffs <= 1;
  }

  return false;
}
