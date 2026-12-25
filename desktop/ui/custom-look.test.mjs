import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

import {
  CUSTOM_LOOK_STARTERS,
  contrastRatio,
  customLookPolarity,
  deriveCustomTokens,
  normalizeHex,
} from './custom-look.js';

const require = createRequire(import.meta.url);
const foundersLook = require('../../web/founders/custom-look.js');

test('desktop and founders custom-look engines guarantee >= 4.5:1 WCAG AA contrast across all starters and extremes', () => {
  const cases = [
    ...CUSTOM_LOOK_STARTERS.map((s) => s.colors),
    { bg: '#000000', surface: '#000000', brand: '#ffffff' },
    { bg: '#ffffff', surface: '#ffffff', brand: '#000000' },
    { bg: '#7f7f7f', surface: '#757575', brand: '#00ffaa' },
    { bg: '#fff3cc', surface: '#f5d78c', brand: '#ffe600' },
  ];

  for (const c of cases) {
    const dDesk = deriveCustomTokens(c);
    assert.ok(dDesk.inkContrastSurface >= 4.5);
    assert.ok(dDesk.mutedContrastSurface >= 4.5);
    assert.ok(contrastRatio(dDesk.tokens['--accent-ink'], dDesk.tokens['--accent']) >= 4.5);

    const dPhone = foundersLook.deriveCustomTokens(c);
    assert.ok(dPhone.inkContrastSurface >= 4.5);
    assert.ok(dPhone.mutedContrastSurface >= 4.5);
    assert.ok(contrastRatio(dPhone.tokens['--accent-ink'], dPhone.tokens['--accent']) >= 4.5);
    assert.ok(foundersLook.toInlineStyle(dPhone).includes(`--bg:${c.bg}`));
  }
});

test('mid-grey #7f7f7f / #757575 selects light polarity in both engines', () => {
  const mid = { bg: '#7f7f7f', surface: '#757575', brand: '#00ffaa' };
  assert.equal(normalizeHex('#ABC'), '#aabbcc');
  assert.equal(customLookPolarity(mid), 'light');
  assert.equal(foundersLook.customLookPolarity(mid), 'light');
  const dPhone = foundersLook.deriveCustomTokens(mid);
  assert.ok(dPhone.inkContrastBg >= 4.5);
  assert.ok(dPhone.inkContrastSurface >= 4.5);
});
