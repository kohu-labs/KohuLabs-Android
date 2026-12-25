// Custom 3-colour RGB Look engine for Kō Desktop (Windows Tauri companion).
// Mirrors the WCAG 2.1 auto-contrast token derivation used across Kohu Labs apps.

export const DESKTOP_RGB_KEY = 'kohu-desktop-custom-look-v1';

export const CUSTOM_LOOK_STARTERS = [
  { id: 'kohu-dark', en: 'Kohu Dark', pt: 'Kohu Escuro', colors: { bg: '#090b11', surface: '#0f131d', brand: '#5b7bff' } },
  { id: 'kohu-light', en: 'Kohu Light', pt: 'Kohu Claro', colors: { bg: '#dfe3ec', surface: '#e9ecf3', brand: '#1c3dff' } },
  { id: 'sunset', en: 'Sunset', pt: 'Pôr do sol', colors: { bg: '#160d10', surface: '#221418', brand: '#ff6b57' } },
  { id: 'mono', en: 'Mono', pt: 'Mono', colors: { bg: '#0d0e10', surface: '#17191d', brand: '#c9ced6' } },
  { id: 'forest', en: 'Forest', pt: 'Floresta', colors: { bg: '#0a120e', surface: '#121e18', brand: '#3ec98c' } },
];

export const CSS_VARS = ['--bg', '--surface', '--ink', '--muted', '--line', '--accent', '--accent-ink', '--acid'];

const HEX6 = /^#[0-9a-f]{6}$/i;
const HEX3 = /^#[0-9a-f]{3}$/i;

function clampByte(n) {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function normalizeHex(input) {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  const withHash = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
  if (HEX6.test(withHash)) return withHash.toLowerCase();
  if (HEX3.test(withHash)) {
    return `#${withHash[1]}${withHash[1]}${withHash[2]}${withHash[2]}${withHash[3]}${withHash[3]}`.toLowerCase();
  }
  return null;
}

export function hexToRgb(hex) {
  const norm = normalizeHex(hex) || '#000000';
  return { r: parseInt(norm.slice(1, 3), 16), g: parseInt(norm.slice(3, 5), 16), b: parseInt(norm.slice(5, 7), 16) };
}

export function rgbToHex(r, g, b) {
  const h = (v) => clampByte(v).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

export function mixHex(a, b, t) {
  const k = Math.max(0, Math.min(1, t));
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  return rgbToHex(ca.r + (cb.r - ca.r) * k, ca.g + (cb.g - ca.g) * k, ca.b + (cb.b - ca.b) * k);
}

function linearChannel(c) {
  const s = clampByte(c) / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  return 0.2126 * linearChannel(r) + 0.7152 * linearChannel(g) + 0.0722 * linearChannel(b);
}

export function contrastRatio(hexA, hexB) {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export function customLookPolarity(colors) {
  return relativeLuminance(colors.surface) * 0.65 + relativeLuminance(colors.bg) * 0.35 > 0.179 ? 'light' : 'dark';
}

function solveContrast(seed, ground, minRatio, secondaryGround) {
  const dualScore = (c) =>
    secondaryGround ? Math.min(contrastRatio(c, ground), contrastRatio(c, secondaryGround)) : contrastRatio(c, ground);
  if (dualScore(seed) >= minRatio) return seed;

  const whiteDual = dualScore('#ffffff');
  const blackDual = dualScore('#000000');
  const bestDualExtreme = whiteDual >= blackDual ? '#ffffff' : '#000000';
  const maxDual = Math.max(whiteDual, blackDual);

  const useDual = Boolean(secondaryGround) && maxDual >= Math.min(minRatio, 4.5);
  const score = useDual ? dualScore : (c) => contrastRatio(c, ground);
  const bestExtreme = useDual
    ? bestDualExtreme
    : contrastRatio('#ffffff', ground) >= contrastRatio('#000000', ground)
      ? '#ffffff'
      : '#000000';

  if (score(bestExtreme) <= minRatio) return bestExtreme;
  if (score(seed) >= minRatio) return seed;

  let lo = 0;
  let hi = 1;
  let best = bestExtreme;
  for (let i = 0; i < 16; i += 1) {
    const mid = (lo + hi) / 2;
    const probe = mixHex(seed, bestExtreme, mid);
    if (score(probe) >= minRatio) { best = probe; hi = mid; } else { lo = mid; }
  }
  return best;
}

export function sanitizeCustomLook(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const bg = normalizeHex(raw.bg);
  const surface = normalizeHex(raw.surface);
  const brand = normalizeHex(raw.brand);
  if (!bg || !surface || !brand) return null;
  return { bg, surface, brand };
}

export function deriveCustomTokens(colors) {
  const safe = sanitizeCustomLook(colors) || CUSTOM_LOOK_STARTERS[0].colors;
  const { bg, surface, brand } = safe;
  const polarity = customLookPolarity(safe);
  const isDark = polarity === 'dark';
  const samePolarity = Math.abs(relativeLuminance(bg) - relativeLuminance(surface)) <= 0.42;
  const secondary = samePolarity ? bg : undefined;

  const ink = solveContrast(isDark ? '#f2efe8' : '#0c0e14', surface, 7.0, secondary);
  const muted = solveContrast(mixHex(ink, surface, 0.42), surface, 4.6, secondary);
  const inkRgb = hexToRgb(ink);
  const lineAlpha = contrastRatio(bg, surface) < 1.12 ? (isDark ? 0.28 : 0.26) : (isDark ? 0.17 : 0.20);
  const line = `rgba(${inkRgb.r}, ${inkRgb.g}, ${inkRgb.b}, ${lineAlpha})`;
  const accent = solveContrast(brand, surface, 3.2);
  const darkAccentInk = contrastRatio('#090b11', accent) >= 4.5 ? '#090b11' : '#000000';
  const accentInk = contrastRatio(darkAccentInk, accent) >= contrastRatio('#ffffff', accent) ? darkAccentInk : '#ffffff';
  const acid = isDark ? '#d4ff3a' : solveContrast('#4f6b00', surface, 4.5);

  return {
    polarity,
    colors: safe,
    tokens: { '--bg': bg, '--surface': surface, '--ink': ink, '--muted': muted, '--line': line, '--accent': accent, '--accent-ink': accentInk, '--acid': acid },
    inkContrastSurface: contrastRatio(ink, surface),
    mutedContrastSurface: contrastRatio(muted, surface),
  };
}

export function loadDesktopLook() {
  try {
    const raw = localStorage.getItem(DESKTOP_RGB_KEY);
    return raw ? sanitizeCustomLook(JSON.parse(raw)) : null;
  } catch (_) {
    return null;
  }
}

export function saveDesktopLook(colors) {
  const safe = sanitizeCustomLook(colors);
  try {
    if (safe) localStorage.setItem(DESKTOP_RGB_KEY, JSON.stringify(safe));
    else localStorage.removeItem(DESKTOP_RGB_KEY);
  } catch (_) { /* ignore */ }
  return safe;
}

export function applyDesktopLook(colors, root = typeof document !== 'undefined' ? document.documentElement : null) {
  if (!root) return null;
  const safe = sanitizeCustomLook(colors);
  if (!safe) {
    delete root.dataset.customLook;
    root.style.removeProperty('color-scheme');
    for (const k of CSS_VARS) root.style.removeProperty(k);
    return null;
  }
  const derived = deriveCustomTokens(safe);
  root.dataset.customLook = '1';
  root.style.colorScheme = derived.polarity;
  for (const k of CSS_VARS) root.style.setProperty(k, derived.tokens[k]);
  return derived;
}
