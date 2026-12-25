/**
 * Turns tessera.yml into everything the page needs: avatar, theme and
 * tiles with their live data resolved.
 */
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { isActive, loadConfig, type Config, type TileConfig, type TileSize } from './config';
import { fetchFavicon, fetchGraph, fetchLichess, fetchRepo, type GraphData, type LichessData, type RepoData } from './live';
import { DEFAULT_SEED, seedFromHex, seedFromPixels, type Seed } from './palette';

/** Resolved tile data ready for rendering by `Tile.astro`. */
export type Tile =
  | { kind: 'link'; size: TileSize; url: string; title: string; description?: string; label?: string; icon: string | null }
  | { kind: 'repo'; size: TileSize; url: string; data: RepoData }
  | { kind: 'graph'; size: TileSize; url: string; user: string; data: GraphData | null }
  | { kind: 'lichess'; size: TileSize; url: string; data: LichessData }
  | { kind: 'note'; size: TileSize; text: string };

/** Fully assembled page payload produced at build time. */
export interface Page {
  config: Config;
  avatar: string | null;
  seed: Seed;
  tiles: Tile[];
}

/** Load `tessera.yml`, derive theme seed & avatar, and resolve all active tiles. */
export async function buildPage(): Promise<Page> {
  const config = loadConfig();
  const image = config.avatar ? await loadImage(config.avatar) : null;

  let seed = DEFAULT_SEED;
  let avatar: string | null = null;
  if (config.theme.seed) {
    seed = seedFromHex(config.theme.seed, config.theme.seed2);
  }
  if (image) {
    try {
      if (!config.theme.seed) {
        const { data } = await sharp(image).resize(64, 64, { fit: 'cover' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        seed = seedFromPixels(data, 4);
      }
      avatar = `data:image/webp;base64,${(await sharp(image).resize(320, 320, { fit: 'cover' }).webp({ quality: 82 }).toBuffer()).toString('base64')}`;
    } catch {
      console.warn(`[tessera] could not decode avatar "${config.avatar}", using the default theme`);
    }
  }

  const tiles = await Promise.all(config.tiles.filter((t) => isActive(t)).map(resolveTile));
  return { config, avatar, seed, tiles };
}

async function loadImage(src: string): Promise<Buffer | null> {
  try {
    if (src.startsWith('github:')) {
      const res = await fetch(`https://github.com/${src.slice(7)}.png?size=320`, { signal: AbortSignal.timeout(8000) });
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
      return { kind: 'link', size: t.size, url: t.url, title: t.title, description: t.description, icon: await fetchFavicon(t.url) };
    case 'social':
      return { kind: 'link', size: t.size, url: t.url, title: t.network, label: handle(t.url), icon: await fetchFavicon(t.url) };
    case 'github-repo': {
      const url = `https://github.com/${t.repo}`;
      const data = await fetchRepo(t.repo);
      return data
        ? { kind: 'repo', size: t.size, url, data }
        : { kind: 'link', size: t.size, url, title: t.repo.split('/')[1]!, label: 'Repository', icon: await fetchFavicon(url) };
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
        : { kind: 'link', size: t.size, url, title: 'Lichess', label: `@${t.user}`, icon: await fetchFavicon(url) };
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
