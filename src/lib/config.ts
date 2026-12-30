import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'yaml';
import { z } from 'zod';
import { EXHIBIT_IDS, isExhibitId } from '../scene/exhibits/registry';

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'must be a hex colour like "#7c6cf0"');
const size = z.enum(['1x1', '2x1', '2x2', '4x1']).default('1x1');
const linkUrl = z.url().refine(
  (value) => ['http:', 'https:', 'mailto:'].includes(new URL(value).protocol),
  'must use http, https, or mailto',
);

// Every tile can be scheduled: it only appears between `from` and `until`.
const base = {
  size,
  from: z.coerce.date().optional(),
  until: z.coerce.date().optional(),
};

const tile = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('link'),
    title: z.string().min(1),
    description: z.string().optional(),
    url: linkUrl,
    ...base,
  }),
  z.object({
    type: z.literal('social'),
    network: z.string().min(1),
    url: linkUrl,
    ...base,
  }),
  z.object({
    type: z.literal('github-repo'),
    repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/, 'must look like "owner/repo"'),
    ...base,
  }),
  z.object({
    type: z.literal('github-graph'),
    user: z.string().min(1),
    ...base,
  }),
  z.object({
    type: z.literal('lichess'),
    user: z.string().min(1),
    ...base,
  }),
  z.object({
    type: z.literal('note'),
    text: z.string().min(1),
    ...base,
  }),
]).superRefine((entry, ctx) => {
  if (entry.from && entry.until && entry.from > entry.until) {
    ctx.addIssue({
      code: 'custom',
      path: ['until'],
      message: 'must be on or after the "from" date',
    });
  }
});

// Projects shown as exhibits in the 3D scene and listed in the index below it.
const project = z
  .object({
    /** Names the page section (`#knightforge`) and picks the exhibit in src/scene/exhibits. */
    id: z
      .string()
      .regex(/^[a-z][a-z0-9-]*$/, 'must be lowercase letters, numbers and dashes')
      .refine(isExhibitId, `must match a registered exhibit (${EXHIBIT_IDS.join(', ')})`),
    title: z.string().min(1),
    summary: z.string().min(1),
    tech: z.array(z.string().min(1)).min(1),
    status: z.string().min(1),
    url: linkUrl.optional(),
    link: z.string().min(1).optional(),
    /** Label for the button that runs the exhibit. */
    control: z.string().min(1),
    /** What the exhibit shows, for people who can't see it. */
    scene: z.string().min(1),
  })
  .refine((p) => !p.url || p.link, { path: ['link'], message: 'a project with a url needs a link label' });

// Projects that are only listed in the index, with no exhibit in the scene.
const listed = z.object({
  title: z.string().min(1),
  summary: z.string().min(1),
  tech: z.array(z.string().min(1)).min(1),
  url: linkUrl,
  link: z.string().min(1),
});

const schema = z.object({
  name: z.string().min(1),
  bio: z.string().default(''),
  avatar: z.string().optional(),
  theme: z
    .object({
      seed: hex.optional(),
      seed2: hex.optional(),
      mode: z.enum(['auto', 'dark', 'light']).default('auto'),
    })
    .default({ mode: 'auto' }),
  projects: z
    .array(project)
    .default([])
    .refine((list) => new Set(list.map((p) => p.id)).size === list.length, 'every project needs a different id'),
  more: z.array(listed).default([]),
  tiles: z.array(tile).min(1),
  /** The "get in touch" part at the end of the page. Leave it out to hide it. */
  contact: z
    .object({ title: z.string().min(1), text: z.string().min(1), email: z.email(), linkedin: linkUrl.optional() })
    .optional(),
});

/** Validated Tessera site configuration parsed from `tessera.yml`. */
export type Config = z.infer<typeof schema>;
/** One project from the `projects` list. */
export type Project = z.infer<typeof project>;
/** Discriminated union of all supported tile entries in `tessera.yml`. */
export type TileConfig = z.infer<typeof tile>;
/** Bento grid footprint for a tile (`1x1`, `2x1`, `2x2`, or `4x1`). */
export type TileSize = z.infer<typeof size>;

/** Load and validate `tessera.yml` against the Zod schema. */
export function loadConfig(path = resolve(process.cwd(), 'tessera.yml')): Config {
  const raw = parse(readFileSync(path, 'utf8'));
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new Error(`tessera.yml is not valid:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

/** Return true if a scheduled tile is active at `now`. */
export function isActive(t: TileConfig, now = new Date()): boolean {
  if (t.from && now < t.from) return false;
  if (t.until && now > t.until) return false;
  return true;
}
