// Deterministic ISO/IEC 16388 Code 39 barcode encoder for asset tags & serial stickers.

const CODE39_PATTERNS: Record<string, string> = {
  "0": "nnnwwnwnn",
  "1": "wnnwnnnnw",
  "2": "nnwwnnnnw",
  "3": "wnwwnnnnn",
  "4": "nnnwwnnnw",
  "5": "wnnwwnnnn",
  "6": "nnwwwnnnn",
  "7": "nnnwnnwnw",
  "8": "wnnwnnwnn",
  "9": "nnwwnnwnn",
  A: "wnnnnwnnw",
  B: "nnwnnwnnw",
  C: "wnwnnwnnn",
  D: "nnnnwwnnw",
  E: "wnnnwwnnn",
  F: "nnwnwwnnn",
  G: "nnnnnwwnw",
  H: "wnnnnwwnn",
  I: "nnwnnwwnn",
  J: "nnnnwwwnn",
  K: "wnnnnnnww",
  L: "nnwnnnnww",
  M: "wnwnnnnwn",
  N: "nnnnwnnww",
  O: "wnnnwnnwn",
  P: "nnwnwnnwn",
  Q: "nnnnnnwww",
  R: "wnnnnnwwn",
  S: "nnwnnnwwn",
  T: "nnnnwnwwn",
  U: "wwnnnnnnw",
  V: "nwwnnnnnw",
  W: "wwwnnnnnn",
  X: "nwnnwnnnw",
  Y: "wwnnwnnnn",
  Z: "nwwnwnnnn",
  "-": "nwnnnnwnw",
  ".": "wwnnnnwnn",
  " ": "nwwnnnwnn",
  $: "nwnwnwnnn",
  "/": "nwnwnnnwn",
  "+": "nwnnnwnwn",
  "%": "nnnwnwnwn",
  "*": "nwnnwnwnn",
};

export interface BarcodeBar {
  x: number;
  width: number;
}

export function normalizeCode39Input(value: string): string {
  return value
    .toUpperCase()
    .replace(/[^A-Z0-9\-. $/+%]/g, "-")
    .trim() || "ASSET";
}

export function encodeCode39(
  rawValue: string,
  options?: { narrow?: number; wide?: number }
): {
  normalized: string;
  bars: BarcodeBar[];
  totalWidth: number;
} {
  const narrow = options?.narrow ?? 2;
  const wide = options?.wide ?? 5;
  const normalized = normalizeCode39Input(rawValue);
  const full = `*${normalized}*`;

  const bars: BarcodeBar[] = [];
  let cursor = 0;

  for (let c = 0; c < full.length; c++) {
    const ch = full[c];
    const pattern = CODE39_PATTERNS[ch] ?? CODE39_PATTERNS["-"];

    for (let i = 0; i < pattern.length; i++) {
      const w = pattern[i] === "w" ? wide : narrow;
      const isBar = i % 2 === 0;
      if (isBar) {
        bars.push({ x: cursor, width: w });
      }
      cursor += w;
    }

    // Inter-character narrow gap
    if (c < full.length - 1) {
      cursor += narrow;
    }
  }

  return { normalized, bars, totalWidth: cursor };
}
