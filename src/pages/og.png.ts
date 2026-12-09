import sharp from 'sharp';
import { loadConfig } from '../lib/config';
import { DEFAULT_SEED, seedFromHex, tokens } from '../lib/palette';

export const prerender = true;

export async function GET() {
  const config = loadConfig();
  const seed = config.theme.seed ? seedFromHex(config.theme.seed, config.theme.seed2) : DEFAULT_SEED;
  const palette = tokens(seed, 'dark');
  const name = escapeXml(truncate(config.name, 28));
  const bioLines = wrapText(config.bio, 68, 2).map(escapeXml);
  const nameSize = config.name.length > 22 ? 58 : 72;
  const bioMarkup = bioLines
    .map(
      (line, index) =>
        `<text x="72" y="${360 + index * 38}" fill="${palette.muted}" font-size="24" font-family="Arial, Helvetica, sans-serif">${line}</text>`,
    )
    .join('');

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
      <defs>
        <linearGradient id="glow" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="${palette.accent}" stop-opacity=".24" />
          <stop offset="1" stop-color="${palette.accent2}" stop-opacity=".02" />
        </linearGradient>
      </defs>
      <rect width="1200" height="630" fill="#06171d" />
      <rect x="650" width="550" height="630" fill="url(#glow)" />
      <circle cx="1070" cy="170" r="190" fill="${palette.accent2}" opacity=".12" />
      <circle cx="1010" cy="510" r="240" fill="${palette.accent}" opacity=".08" />
      <rect x="72" y="104" width="64" height="6" rx="3" fill="${palette.accent}" />
      <text x="72" y="150" fill="${palette.muted}" font-size="18" font-family="Arial, Helvetica, sans-serif" letter-spacing="4">TESSERA / PERSONAL PAGE</text>
      <text x="72" y="292" fill="${palette.text}" font-size="${nameSize}" font-family="Arial, Helvetica, sans-serif" font-weight="700">${name}</text>
      ${bioMarkup}
      <line x1="72" y1="440" x2="1128" y2="440" stroke="${palette.border}" stroke-width="2" />
      <text x="72" y="490" fill="${palette.accent}" font-size="20" font-family="Arial, Helvetica, sans-serif" letter-spacing="3">PROJECTS · LINKS · ACTIVITY</text>
      <text x="72" y="566" fill="${palette.muted}" font-size="16" font-family="Arial, Helvetica, sans-serif" letter-spacing="3">BUILT WITH TESSERA</text>
    </svg>`;

  const image = await sharp(Buffer.from(svg)).png().toBuffer();
  return new Response(image, {
    headers: {
      'Content-Type': 'image/png',
    },
  });
}

function truncate(value: string, maxLength: number): string {
  const text = value.replace(/\s+/g, ' ').trim();
  return text.length > maxLength ? `${text.slice(0, maxLength - 1).trimEnd()}…` : text;
}

function wrapText(value: string, maxLength: number, maxLines: number): string[] {
  const words = value.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const lines: string[] = [];

  while (words.length && lines.length < maxLines) {
    let line = '';
    while (words.length) {
      const word = words[0]!;
      if (line && line.length + word.length + 1 > maxLength) break;
      words.shift();
      if (!line && word.length > maxLength) {
        line = `${word.slice(0, maxLength - 1)}…`;
        break;
      }
      line = line ? `${line} ${word}` : word;
    }
    lines.push(line);
  }

  if (words.length && lines.length) {
    const last = lines.length - 1;
    lines[last] = `${lines[last]!.slice(0, maxLength - 1).trimEnd()}…`;
  }
  return lines;
}

function escapeXml(value: string): string {
  const escapes: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&apos;',
  };
  return value.replace(/[\u0000-\u001f\u007f&<>"']/g, (character) => {
    if (character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127) return ' ';
    return escapes[character]!;
  });
}
