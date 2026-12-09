import assert from 'node:assert/strict';
import { test } from 'node:test';
import { wcagContrast } from 'culori';
import { seedFromPixels, tokens, type Seed } from './palette';

test('ignores fully transparent pixels when extracting the dominant hue', () => {
  const seed = seedFromPixels(
    new Uint8Array([
      0, 0, 255, 255,
      0, 0, 255, 255,
      255, 0, 0, 0,
    ]),
    4,
  );
  const difference = Math.abs(seed.h - 264);
  assert.ok(Math.min(difference, 360 - difference) < 20);
});

test('keeps generated text and accent colours at WCAG AA contrast', () => {
  const seeds: Seed[] = [
    { h: 285, c: 0.14, h2: 185 },
    { h: 0, c: 0.2, h2: 120 },
    { h: 120, c: 0.11, h2: 300 },
    { h: 50, c: 0.02, h2: 90 },
  ];

  for (const seed of seeds) {
    for (const mode of ['dark', 'light'] as const) {
      const palette = tokens(seed, mode);
      const backgrounds = [palette.bg, palette.surface, palette.surface2];
      const foregrounds = [palette.text, palette.muted, palette.accent, palette.accent2];

      for (const foreground of foregrounds) {
        for (const background of backgrounds) {
          assert.ok(
            wcagContrast(foreground, background) >= 4.5,
            `${mode} foreground ${foreground} does not meet contrast on ${background}`,
          );
        }
      }

      assert.ok(wcagContrast(palette.accentInk, palette.accent) >= 4.5);
    }
  }
});
