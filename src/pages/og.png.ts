import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { loadConfig } from '../lib/config';

export const prerender = true;

export async function GET() {
  const config = loadConfig();
  const name = wrapText(config.name, 12, 3);
  const bio = wrapText(config.bio, 40, 3);
  const text = (lines: string[], y: number, step: number, attributes: string) =>
    lines.map((line, i) => `<text x="64" y="${y + i * step}" font-family="Arial, Helvetica, sans-serif" ${attributes}>${escapeXml(line)}</text>`).join('');
  const top = 330 - (name.length - 1) * 38;
  const after = top + (name.length - 1) * 80 + 58;

  // A still of the scene (tools/assets/capture.mjs), shaded on the left to carry the name.
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
      <defs>
        <linearGradient id="shade"><stop offset="0" stop-color="#03090b" stop-opacity=".88" /><stop offset=".62" stop-color="#03090b" stop-opacity="0" /></linearGradient>
      </defs>
      <rect width="1200" height="630" fill="url(#shade)" />
      ${text(name, top, 80, 'fill="#edf3f2" font-size="84" font-weight="700" letter-spacing="-2"')}
      ${text(bio, after, 36, 'fill="#c3d2d2" font-size="26"')}
    </svg>`;

  const scene = readFileSync('src/assets/stills/social.webp');
  const image = await sharp(scene).composite([{ input: Buffer.from(svg) }]).png({ compressionLevel: 9 }).toBuffer();
  return new Response(image, {
    headers: {
      'Content-Type': 'image/png',
    },
  });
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
