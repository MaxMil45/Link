/**
 * Build-time data for live tiles. Every fetch fails soft: on error it returns
 * null and the tile falls back to a plain link, so a build never breaks
 * because an API is down or you're offline.
 */

const token = process.env.GITHUB_TOKEN;
const ghHeaders: Record<string, string> = {
  accept: 'application/vnd.github+json',
  ...(token ? { authorization: `Bearer ${token}` } : {}),
};

async function getJson<T>(url: string, init: RequestInit = {}): Promise<T | null> {
  try {
    const res = await fetch(url, {
      ...init,
      headers: { 'user-agent': 'tessera-build', ...(init.headers as Record<string, string>) },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export interface RepoData {
  name: string;
  description: string | null;
  stars: number;
  language: string | null;
  pushedAt: string;
  url: string;
}

export async function fetchRepo(repo: string): Promise<RepoData | null> {
  const r = await getJson<any>(`https://api.github.com/repos/${repo}`, { headers: ghHeaders });
  if (!r) return null;
  return {
    name: r.name,
    description: r.description,
    stars: r.stargazers_count,
    language: r.language,
    pushedAt: r.pushed_at,
    url: r.html_url,
  };
}

export interface GraphData {
  total: number;
  /** Weeks of 7 daily contribution counts, oldest first. */
  weeks: number[][];
}

/** The contribution graph needs GraphQL, which needs a token (Actions provides one). */
export async function fetchGraph(user: string): Promise<GraphData | null> {
  if (!token) return null;
  const query = `query($u:String!){user(login:$u){contributionsCollection{contributionCalendar{totalContributions weeks{contributionDays{contributionCount}}}}}}`;
  const r = await getJson<any>('https://api.github.com/graphql', {
    method: 'POST',
    headers: { ...ghHeaders, 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables: { u: user } }),
  });
  const cal = r?.data?.user?.contributionsCollection?.contributionCalendar;
  if (!cal) return null;
  return {
    total: cal.totalContributions,
    weeks: cal.weeks.map((w: any) => w.contributionDays.map((d: any) => d.contributionCount)),
  };
}

export interface LichessData {
  username: string;
  ratings: { name: string; rating: number }[];
}

export async function fetchLichess(user: string): Promise<LichessData | null> {
  const r = await getJson<any>(`https://lichess.org/api/user/${encodeURIComponent(user)}`);
  if (!r?.perfs) return null;
  const ratings = ['bullet', 'blitz', 'rapid', 'classical']
    .filter((k) => r.perfs[k]?.games > 0)
    .map((k) => ({ name: k[0]!.toUpperCase() + k.slice(1), rating: r.perfs[k].rating as number }));
  return { username: r.username, ratings };
}

/** Download a site's favicon at build time so visitors' browsers never call a third party. */
export async function fetchFavicon(url: string): Promise<string | null> {
  try {
    const host = new URL(url).hostname;
    if (!host) return null;
    const res = await fetch(`https://www.google.com/s2/favicons?domain=${host}&sz=64`, {
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 100) return null;
    return `data:${res.headers.get('content-type') ?? 'image/png'};base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}
