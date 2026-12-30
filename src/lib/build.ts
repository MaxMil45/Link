/**
 * Turns tessera.yml into everything the page needs: theme and
 * tiles with their live data resolved.
 */
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { isActive, loadConfig, type Config, type TileConfig, type TileSize } from './config';
import { fetchGraph, fetchLichess, fetchRepo, type GraphData, type LichessData, type RepoData } from './live';
import { DEFAULT_SEED, seedFromHex, seedFromPixels, type Seed } from './palette';

/** Resolved tile data ready for rendering by `Tile.astro`. */
export type Tile =
  | { kind: 'link'; size: TileSize; url: string; title: string; description?: string; label?: string }
  | { kind: 'repo'; size: TileSize; url: string; data: RepoData }
  | { kind: 'graph'; size: TileSize; url: string; user: string; data: GraphData | null }
  | { kind: 'lichess'; size: TileSize; url: string; data: LichessData }
  | { kind: 'note'; size: TileSize; text: string };

/** Fully assembled page payload produced at build time. */
export interface Page {
  config: Config;
  seed: Seed;
  tiles: Tile[];
}

/** Load `tessera.yml`, derive theme seed, and resolve all active tiles. */
export async function buildPage(configPath?: string): Promise<Page> {
  const config = loadConfig(configPath);

  let seed = DEFAULT_SEED;
  if (config.theme.seed) {
    seed = seedFromHex(config.theme.seed, config.theme.seed2);
  } else if (config.avatar) {
    const image = await loadImage(config.avatar);
    if (image) {
      try {
        const { data } = await sharp(image).resize(64, 64, { fit: 'cover' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        seed = seedFromPixels(data, 4);
      } catch {
        console.warn(`[tessera] could not decode avatar "${config.avatar}", using the default theme`);
      }
    }
  }

  const tiles = await Promise.all(config.tiles.filter((t) => isActive(t)).map(resolveTile));
  return { config, seed, tiles };
}

async function loadImage(src: string): Promise<Buffer | null> {
  try {
    if (src.startsWith('github:')) {
      const res = await fetch(`https://github.com/${encodeURIComponent(src.slice(7))}.png?size=320`, { signal: AbortSignal.timeout(8000) });
      return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
    }
    if (/^https?:\/\//.test(src)) {
      const res = await fetch(src, { signal: AbortSignal.timeout(8000) });
      return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
    }
    return await readFile(resolve(process.cwd(), src));
  } catch {
    console.warn(`[tessera] could not load avatar "${src}", using the default theme`);
    return null;
  }
}

async function resolveTile(t: TileConfig): Promise<Tile> {
  switch (t.type) {
    case 'link':
      return { kind: 'link', size: t.size, url: t.url, title: t.title, description: t.description };
    case 'social':
      return { kind: 'link', size: t.size, url: t.url, title: t.network, label: handle(t.url) };
    case 'github-repo': {
      const url = `https://github.com/${t.repo}`;
      const data = await fetchRepo(t.repo);
      return data
        ? { kind: 'repo', size: t.size, url, data }
        : { kind: 'link', size: t.size, url, title: t.repo.split('/')[1]!, label: 'Repository' };
    }
    case 'github-graph': {
      const url = `https://github.com/${t.user}`;
      const data = await fetchGraph(t.user);
      return { kind: 'graph', size: t.size, url, user: t.user, data };
    }
    case 'lichess': {
      const url = `https://lichess.org/@/${t.user}`;
      const data = await fetchLichess(t.user);
      return data && data.ratings.length
        ? { kind: 'lichess', size: t.size, url, data }
        : { kind: 'link', size: t.size, url, title: 'Lichess', label: `@${t.user}` };
    }
    case 'note':
      return { kind: 'note', size: t.size, text: t.text };
  }
}

/** "https://github.com/MaxMil45" → "MaxMil45", for the small label on social tiles. */
function handle(url: string): string | undefined {
  try {
    const u = new URL(url);
    if (u.protocol === 'mailto:') return u.pathname;
    const last = u.pathname.split('/').filter(Boolean).pop();
    return last ? `@${last.replace(/^@/, '')}` : u.hostname.replace(/^www\./, '');
  } catch {
    return undefined;
  }
}

/** Format a GitHub repo tile's metadata line: stars, primary language and last update. */
export function formatRepoMeta(data: Pick<RepoData, 'stars' | 'language' | 'pushedAt'>, now = Date.now()): string {
  const stars = data.stars > 0 ? `${data.stars.toLocaleString('en-GB')} ${data.stars === 1 ? 'star' : 'stars'}` : '';
  const updated = relativeAgo(data.pushedAt, now);
  return [stars, data.language, updated && `Updated ${updated}`].filter(Boolean).join(' / ');
}

function relativeAgo(iso: string, now: number): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const days = Math.max(0, Math.round((now - ms) / 86_400_000));
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  if (days < 30) return rtf.format(-days, 'day');
  if (days < 365) return rtf.format(-Math.round(days / 30), 'month');
  return rtf.format(-Math.round(days / 365), 'year');
}
