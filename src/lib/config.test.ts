import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { stringify } from 'yaml';
import { loadConfig } from './config';

async function withConfig(tile: object, check: (path: string) => void): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), 'tessera-config-'));
  const path = join(directory, 'tessera.yml');
  try {
    await writeFile(path, stringify({ name: 'Test', tiles: [tile] }));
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
