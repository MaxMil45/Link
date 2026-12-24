import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { stringify } from 'yaml';
import { loadConfig } from './config';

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
  id: 'example',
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

test('every project in tessera.yml has an exhibit, and private ones have no link', () => {
  const { projects } = loadConfig();
  assert.deepEqual(
    projects.map((p) => p.id),
    ['smartdoorbell', 'knightforge', 'contextflow', 'ownership', 'stonesoup', 'gamesboard', 'whydunit'],
  );
  for (const p of projects) {
    if (p.status === 'Currently building') assert.equal(p.url, undefined);
    else assert.ok(p.url);
  }
});
