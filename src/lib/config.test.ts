import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { stringify } from 'yaml';
import { EXHIBIT_IDS } from '../scene/exhibits/registry';
import { isActive, loadConfig } from './config';

async function withConfig(tile: object, check: (path: string) => void, extra: object = {}): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), 'tessera-config-'));
  const path = join(directory, 'tessera.yml');
  try {
    await writeFile(path, stringify({ name: 'Test', tiles: [tile], ...extra }));
    check(path);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

const link = (url: string, schedule: { from?: string; until?: string } = {}) => ({
  type: 'link',
  title: 'Example',
  url,
  ...schedule,
});

test('accepts supported tile URL protocols', async () => {
  for (const url of ['https://example.com', 'http://example.com', 'mailto:hello@example.com']) {
    await withConfig(link(url), (path) => assert.doesNotThrow(() => loadConfig(path)));
  }
});

test('rejects unsupported tile URL protocols', async () => {
  for (const url of ['javascript:alert(1)', 'ftp://example.com']) {
    await withConfig(link(url), (path) =>
      assert.throws(() => loadConfig(path), /must use http, https, or mailto/),
    );
  }
});

test('accepts ordered schedule dates, including the same date', async () => {
  await withConfig(
    link('https://example.com', { from: '2027-03-01', until: '2027-03-01' }),
    (path) => assert.doesNotThrow(() => loadConfig(path)),
  );
});

test('rejects a schedule ending before it starts', async () => {
  await withConfig(
    link('https://example.com', { from: '2027-03-16', until: '2027-03-15' }),
    (path) => assert.throws(() => loadConfig(path), /must be on or after the "from" date/),
  );
});

const project = {
  id: EXHIBIT_IDS[0],
  title: 'Example',
  summary: 'What it does.',
  tech: ['TypeScript'],
  status: 'Live',
  control: 'Run it',
  scene: 'A description.',
};
const withProjects = (projects: object[], check: (path: string) => void) =>
  withConfig(link('https://example.com'), check, { projects });

test('accepts a project with no link', async () => {
  await withProjects([project], (path) => assert.equal(loadConfig(path).projects[0]?.url, undefined));
});

test('rejects a project url without a link label, and unsafe project urls', async () => {
  await withProjects([{ ...project, url: 'https://example.com' }], (path) =>
    assert.throws(() => loadConfig(path), /needs a link label/),
  );
  await withProjects([{ ...project, url: 'javascript:alert(1)', link: 'Open' }], (path) =>
    assert.throws(() => loadConfig(path), /must use http, https, or mailto/),
  );
});

test('rejects two projects with the same id', async () => {
  await withProjects([project, project], (path) => assert.throws(() => loadConfig(path), /different id/));
});

test('rejects a project whose id is not a registered exhibit', async () => {
  await withProjects([{ ...project, id: 'not-an-exhibit' }], (path) =>
    assert.throws(() => loadConfig(path), /must match a registered exhibit/),
  );
});

test('accepts registered exhibits in a custom order or subset', async () => {
  const custom = [EXHIBIT_IDS[EXHIBIT_IDS.length - 1]!, EXHIBIT_IDS[0]!];
  await withProjects(
    custom.map((id) => ({ ...project, id })),
    (path) => assert.deepEqual(loadConfig(path).projects.map((p) => p.id), custom),
  );
});

test('every project in tessera.yml matches the registered exhibits, and private ones have no link', () => {
  const { projects } = loadConfig();
  assert.deepEqual(
    [...projects.map((p) => p.id)].sort(),
    [...EXHIBIT_IDS].sort(),
  );
  for (const p of projects) {
    if (p.status === 'Currently building') assert.equal(p.url, undefined);
    else assert.ok(p.url);
  }
});

test('every stop in tessera.yml and the social preview has still images', () => {
  const { projects } = loadConfig();
  const dir = resolve(process.cwd(), 'src/assets/stills');
  assert.ok(existsSync(join(dir, 'social.webp')), 'missing social.webp');
  for (const id of ['arrival', ...projects.map((p) => p.id), 'overview']) {
    for (const shape of ['wide', 'tall']) {
      const file = `${id}-${shape}.webp`;
      assert.ok(existsSync(join(dir, file)), `missing still ${file}`);
    }
  }
});

test('isActive honours scheduled tile start and end bounds', () => {
  const tile = {
    type: 'link' as const,
    size: '1x1' as const,
    title: 'Event',
    url: 'https://example.com',
    from: new Date('2027-03-01T00:00:00Z'),
    until: new Date('2027-03-15T00:00:00Z'),
  };
  assert.equal(isActive(tile, new Date('2027-02-28T23:59:59Z')), false);
  assert.equal(isActive(tile, new Date('2027-03-01T00:00:00Z')), true);
  assert.equal(isActive(tile, new Date('2027-03-15T00:00:00Z')), true);
  assert.equal(isActive(tile, new Date('2027-03-15T00:00:01Z')), false);
});
