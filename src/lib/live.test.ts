import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { fetchGraph, fetchLichess, fetchRepo } from './live';

const realFetch = globalThis.fetch;
const realToken = process.env.GITHUB_TOKEN;

afterEach(() => {
  globalThis.fetch = realFetch;
  if (realToken === undefined) delete process.env.GITHUB_TOKEN;
  else process.env.GITHUB_TOKEN = realToken;
});

function mockJson(body: unknown, status = 200) {
  globalThis.fetch = async () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });
}

test('fetchRepo rejects malformed 200 payloads instead of breaking date formatting', async () => {
  mockJson({ name: 'demo', html_url: 'https://github.com/u/demo', pushed_at: 'not-a-date' });
  assert.equal(await fetchRepo('u/demo'), null);

  mockJson({ name: '   ', html_url: 'https://github.com/u/demo', pushed_at: '2026-01-01T00:00:00Z' });
  assert.equal(await fetchRepo('u/demo'), null);

  mockJson({ name: 'demo' });
  assert.equal(await fetchRepo('u/demo'), null);
});

test('fetchRepo normalises optional fields on valid payloads', async () => {
  mockJson({
    name: 'demo',
    description: null,
    stargazers_count: 5,
    language: 'Rust',
    pushed_at: '2026-01-01T00:00:00Z',
    html_url: 'https://github.com/u/demo',
  });
  assert.deepEqual(await fetchRepo('u/demo'), {
    name: 'demo',
    description: null,
    stars: 5,
    language: 'Rust',
    pushedAt: '2026-01-01T00:00:00Z',
    url: 'https://github.com/u/demo',
  });
});

test('fetchLichess rejects malformed payloads and skips non-numeric ratings', async () => {
  mockJson({ perfs: { blitz: { games: 10, rating: 1500 } } });
  assert.equal(await fetchLichess('player'), null);

  mockJson({ username: ' ', perfs: { blitz: { games: 10, rating: 1500 } } });
  assert.equal(await fetchLichess('player'), null);

  mockJson({
    username: 'player',
    perfs: {
      bullet: { games: 5, rating: NaN },
      blitz: { games: 12, rating: 1600 },
      rapid: { games: 0, rating: 1500 },
    },
  });
  assert.deepEqual(await fetchLichess('player'), {
    username: 'player',
    ratings: [{ name: 'Blitz', rating: 1600 }],
  });
});

test('fetchGraph returns null without a token', async () => {
  delete process.env.GITHUB_TOKEN;
  globalThis.fetch = async () => {
    throw new Error('should not be called');
  };
  assert.equal(await fetchGraph('user'), null);
});

test('fetchGraph rejects empty calendars and negative counts so the tile falls back', async () => {
  process.env.GITHUB_TOKEN = 'test-token';

  mockJson({
    data: { user: { contributionsCollection: { contributionCalendar: { totalContributions: 0, weeks: [] } } } },
  });
  assert.equal(await fetchGraph('user'), null);

  mockJson({
    data: {
      user: {
        contributionsCollection: {
          contributionCalendar: { totalContributions: 1, weeks: [{ contributionDays: [] }] },
        },
      },
    },
  });
  assert.equal(await fetchGraph('user'), null);

  mockJson({
    data: {
      user: {
        contributionsCollection: {
          contributionCalendar: {
            totalContributions: 3,
            weeks: [{ contributionDays: [{ contributionCount: 1 }, { contributionCount: 2 }] }],
          },
        },
      },
    },
  });
  assert.deepEqual(await fetchGraph('user'), { total: 3, weeks: [[1, 2]] });
});
