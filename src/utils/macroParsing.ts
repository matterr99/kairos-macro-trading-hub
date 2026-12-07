const FX_PAIR_PRIORITY = ['EUR', 'GBP', 'AUD', 'NZD', 'USD', 'CAD', 'CHF', 'JPY'] as const;

export function parseMacroNumber(raw?: string | number | null): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }

  let s = String(raw)
    .replace(/[\u00A0\u200B\r\n\t]/g, '')
    .trim();
  if (!s || s === '-' || s === '—' || /^n\/?a$/i.test(s) || /^nd$/i.test(s)) {
    return null;
  }

  // Detect magnitude suffix before stripping symbols
  let multiplier = 1;
  const suffixMatch = s.match(/([kKmMbBtT])\s*%?$/);
  if (suffixMatch) {
    const ch = suffixMatch[1].toUpperCase();
    if (ch === 'K') multiplier = 1e3;
    else if (ch === 'M') multiplier = 1e6;
    else if (ch === 'B') multiplier = 1e9;
    else if (ch === 'T') multiplier = 1e12;
  }

  // Normalize currency/percent/unit symbols & spaces
  s = s.replace(/[$€£¥%\s]/g, '').replace(/[kKmMbBtT]$/i, '');
  if (!s || s === '+' || s === '-') return null;

  // Handle thousands and European decimal commas
  if (s.includes(',') && !s.includes('.')) {
    const parts = s.split(',');
    const intDigits = parts[0].replace(/^[+-]/, '');
    if (
      parts.length === 2 &&
      parts[1].length === 3 &&
      /^\d+$/.test(intDigits) &&
      intDigits !== '0' &&
      /^\d{3}$/.test(parts[1])
    ) {
      s = s.replace(/,/g, '');
    } else if (parts.length > 2) {
      s = s.replace(/,/g, '');
    } else {
      s = s.replace(',', '.');
    }
  } else if (s.includes(',') && s.includes('.')) {
    if (s.lastIndexOf('.') < s.lastIndexOf(',')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  }

  const m = s.match(/^[+-]?\d+(?:\.\d+)?/);
  if (!m) return null;
  const num = parseFloat(m[0]);
  if (!Number.isFinite(num)) return null;
  return num * multiplier;
}

export function parseTimeToMinutes(timeStr?: string): number {
  const s = String(timeStr || '').trim();
  if (!s || s === '—' || s === '-' || /all\s*day|tentative|holiday/i.test(s)) {
    return 9999;
  }

  const ampm = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)\b/i);
  if (ampm) {
    let h = parseInt(ampm[1], 10);
    const min = parseInt(ampm[2], 10);
    const isPm = ampm[3].toLowerCase() === 'pm';
    if (isPm && h < 12) h += 12;
    if (!isPm && h === 12) h = 0;
    if (h >= 0 && h < 24 && min >= 0 && min < 60) {
      return h * 60 + min;
    }
  }

  const match24 = s.match(/(\d{1,2}):(\d{2})/);
  if (match24) {
    const h = parseInt(match24[1], 10);
    const min = parseInt(match24[2], 10);
    if (h >= 0 && h < 24 && min >= 0 && min < 60) {
      return h * 60 + min;
    }
  }

  return 9999;
}

export function formatCanonicalFxPair(
  strongCcy: string,
  weakCcy: string
): { pair: string; bias: 'BULLISH' | 'BEARISH' } {
  const strong = strongCcy.toUpperCase().trim();
  const weak = weakCcy.toUpperCase().trim();
  const strongIdx = FX_PAIR_PRIORITY.indexOf(strong as (typeof FX_PAIR_PRIORITY)[number]);
  const weakIdx = FX_PAIR_PRIORITY.indexOf(weak as (typeof FX_PAIR_PRIORITY)[number]);

  const sRank = strongIdx === -1 ? 99 : strongIdx;
  const wRank = weakIdx === -1 ? 99 : weakIdx;

  if (sRank <= wRank) {
    return { pair: `${strong}/${weak}`, bias: 'BULLISH' };
  }
  return { pair: `${weak}/${strong}`, bias: 'BEARISH' };
}

export function getIsoDateDayDiff(
  isoA: string | null | undefined,
  isoB: string | null | undefined
): number | null {
  if (!isoA || !isoB) return null;
  const matchA = String(isoA).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  const matchB = String(isoB).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!matchA || !matchB) return null;

  const utcA = Date.UTC(Number(matchA[1]), Number(matchA[2]) - 1, Number(matchA[3]));
  const utcB = Date.UTC(Number(matchB[1]), Number(matchB[2]) - 1, Number(matchB[3]));
  if (!Number.isFinite(utcA) || !Number.isFinite(utcB)) return null;

  return Math.abs(Math.round((utcA - utcB) / 86400000));
}
