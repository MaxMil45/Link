import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, test } from 'node:test';
import { stringify } from 'yaml';
import { buildPage } from './build';

const realFetch = globalThis.fetch;
const realToken = process.env.GITHUB_TOKEN;

afterEach(() => {
  globalThis.fetch = realFetch;
  if (realToken === undefined) delete process.env.GITHUB_TOKEN;
  else process.env.GITHUB_TOKEN = realToken;
});

test('buildPage makes no outside requests for tessera.yml when GITHUB_TOKEN is unset', async () => {
  delete process.env.GITHUB_TOKEN;
  const called: string[] = [];
  globalThis.fetch = async (input) => {
    called.push(String(input));
    throw new Error(`unexpected fetch: ${String(input)}`);
  };

  const page = await buildPage();
  assert.deepEqual(called, []);
  assert.equal(page.tiles.length, 4);
  assert.equal(page.tiles[0]?.kind, 'graph');
});

test('buildPage falls back cleanly when live APIs fail without fetching favicons', async () => {
  process.env.GITHUB_TOKEN = 'test-token';
  const called: string[] = [];
  globalThis.fetch = async (input) => {
    called.push(String(input));
    throw new Error('network timeout');
  };

  const directory = await mkdtemp(join(tmpdir(), 'tessera-build-'));
  const path = join(directory, 'tessera.yml');
  try {
    await writeFile(
      path,
      stringify({
        name: 'Test',
        avatar: 'github:example',
        theme: { seed: '#124f65', mode: 'dark' },
        tiles: [
          { type: 'github-graph', user: 'example' },
          { type: 'github-repo', repo: 'example/demo' },
          { type: 'lichess', user: 'example' },
          { type: 'link', title: 'Site', url: 'https://example.com' },
        ],
      }),
    );

    const page = await buildPage(path);
    assert.deepEqual(called, [
      'https://api.github.com/graphql',
      'https://api.github.com/repos/example/demo',
      'https://lichess.org/api/user/example',
    ]);
    assert.deepEqual(page.tiles, [
      { kind: 'graph', size: '1x1', url: 'https://github.com/example', user: 'example', data: null },
      { kind: 'link', size: '1x1', url: 'https://github.com/example/demo', title: 'demo', label: 'Repository' },
      { kind: 'link', size: '1x1', url: 'https://lichess.org/@/example', title: 'Lichess', label: '@example' },
      { kind: 'link', size: '1x1', url: 'https://example.com', title: 'Site', description: undefined },
    ]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
