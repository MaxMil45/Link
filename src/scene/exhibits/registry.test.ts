import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Director, STOPS } from '../director';
import { COUNT, G, angleOf, setPowerCount } from '../shared';
import { EXHIBIT_COUNT, EXHIBIT_IDS, EXHIBIT_REGISTRY, EXHIBITS, isExhibitId, resolveExhibits } from './index';

test('registry keys match EXHIBIT_IDS 1:1 with complete exhibit definitions', () => {
  assert.equal(EXHIBIT_COUNT, EXHIBIT_IDS.length);
  assert.equal(EXHIBITS.length, EXHIBIT_IDS.length);
  assert.deepEqual(Object.keys(EXHIBIT_REGISTRY), [...EXHIBIT_IDS]);
  for (const id of EXHIBIT_IDS) {
    assert.equal(isExhibitId(id), true);
    const def = EXHIBIT_REGISTRY[id];
    assert.equal(typeof def.create, 'function');
    assert.equal(def.framing.pos.length, 3);
    assert.equal(def.framing.look.length, 3);
  }
  assert.equal(isExhibitId('unknown'), false);
});

test('resolveExhibits honours custom ordering and subsets, and rejects unknown IDs', () => {
  const reversed = [...EXHIBIT_IDS].reverse();
  assert.deepEqual(
    resolveExhibits(reversed),
    reversed.map((id) => EXHIBIT_REGISTRY[id]),
  );
  assert.deepEqual(resolveExhibits([]), []);
  assert.throws(() => resolveExhibits(['nonexistent']), /Unknown exhibit id/);
});

test('COUNT, STOPS, G.power, and angleOf derive from the exhibit registry', () => {
  assert.equal(COUNT, EXHIBIT_COUNT);
  assert.equal(STOPS, EXHIBIT_COUNT + 2);
  assert.equal(G.power.value.length, EXHIBIT_COUNT);

  const powerRef = G.power;
  setPowerCount(3);
  assert.equal(G.power, powerRef);
  assert.equal(G.power.value.length, 3);
  setPowerCount(0);
  assert.equal(G.power.value.length, 1);
  setPowerCount(COUNT);
  assert.equal(G.power.value.length, COUNT);

  // Symmetric around the ring with the arrival gap at angle 0.
  assert.ok(Math.abs(angleOf(0, 3) - Math.PI / 2) < 1e-9);
  assert.ok(Math.abs(angleOf(1, 3) - Math.PI) < 1e-9);
  assert.ok(Math.abs(angleOf(2, 3) - (3 * Math.PI) / 2) < 1e-9);
});

test('Director builds arrival, exhibit stops, and overview poses for any exhibit count', () => {
  const subset = resolveExhibits([EXHIBIT_IDS[0], EXHIBIT_IDS[1], EXHIBIT_IDS[2]]);
  const director = new Director(subset.map((e) => e.framing));
  assert.equal(director.poses.length, subset.length + 2);

  const empty = new Director([]);
  assert.equal(empty.poses.length, 2);
});
