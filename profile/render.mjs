import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildAvatarGrid, buildSevenShades } from './lib/avatar.mjs';
import { embedFontCss } from './lib/font.mjs';
import { getIcon } from './lib/icons.mjs';
import { renderPixelNameGrid } from './lib/pixel-font.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(__dirname, 'config.json');
const DATA_PATH = path.join(__dirname, 'data', 'github.json');
const CARDS_DIR = path.join(__dirname, 'cards');

const CYCLE = '12s';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function hashSeed(input) {
  const digest = crypto.createHash('sha256').update(String(input)).digest('hex');
  return digest.slice(0, 7);
}

function pseudoRandom(seedInt) {
  let x = (seedInt + 1) * 2654435761;
  x ^= x >>> 16;
  x = Math.imul(x, 2246822519);
  x ^= x >>> 13;
  return (x >>> 0) / 4294967296;
}

function wrapText(text, maxChars, maxLines = 2) {
  const words = String(text || '').trim().split(/\s+/);
  const lines = [];
  let current = '';

  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length <= maxChars) {
      current = next;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines) {
    const usedWords = lines.join(' ').split(/\s+/).length;
    if (usedWords < words.length) {
      lines[maxLines - 1] = lines[maxLines - 1].slice(0, Math.max(0, maxChars - 3)).trimEnd() + '...';
    }
  }
  return lines;
}

function formatShortDate(iso) {
  if (!iso) return '—';
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function formatNumber(n) {
  return Number(n || 0).toLocaleString('en-US');
}

function buildSampleData(config) {
  const weeks = [];
  const baseDate = new Date('2026-12-13T00:00:00Z');
  baseDate.setUTCDate(baseDate.getUTCDate() - 52 * 7 - baseDate.getUTCDay());

  let totalContributions = 0;
  for (let w = 0; w < 53; w += 1) {
    const days = [];
    for (let d = 0; d < 7; d += 1) {
      const cur = new Date(baseDate);
      cur.setUTCDate(baseDate.getUTCDate() + w * 7 + d);
      const iso = cur.toISOString().slice(0, 10);
      const isStreak = w >= 28 && w <= 31 && (w > 28 || d >= 2) && (w < 31 || d <= 4);
      const r = pseudoRandom(w * 7 + d + 17);
      let count = 0;
      if (isStreak) {
        count = 4 + Math.floor(r * 9);
      } else if (r > 0.42) {
        count = 1 + Math.floor((r - 0.42) * 14);
      }
      totalContributions += count;
      const contributionLevel =
        count === 0
          ? 'NONE'
          : count <= 2
            ? 'FIRST_QUARTILE'
            : count <= 5
              ? 'SECOND_QUARTILE'
              : count <= 8
                ? 'THIRD_QUARTILE'
                : 'FOURTH_QUARTILE';
      days.push({ date: iso, contributionCount: count, contributionLevel });
    }
    weeks.push({ contributionDays: days });
  }

  return {
    isSample: true,
    username: config.username,
    followers: 12,
    stats: {
      commits: 486,
      prs: 28,
      issues: 14,
      stars: 42,
      repos: 24,
    },
    languages: [
      { name: 'Python', percent: 44 },
      { name: 'TypeScript', percent: 26 },
      { name: 'JavaScript', percent: 14 },
      { name: 'Jupyter Notebook', percent: 8 },
      { name: 'C++', percent: 5 },
      { name: 'Other', percent: 3 },
    ],
    calendar: {
      totalContributions,
      weeks,
      longestStreak: { count: 24, start: weeks[28].contributionDays[2].date, end: weeks[31].contributionDays[4].date },
      currentStreak: { count: 5, start: weeks[52].contributionDays[0].date, end: weeks[52].contributionDays[4].date },
    },
  };
}

function getTheme(config, mode) {
  return config.colors[mode];
}

async function wrapSvg({ width, height, mode, theme, regularText = '', boldText = '', styles = '', body = '' }) {
  const fontCss = await embedFontCss(regularText, boldText);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none" role="img">
  <style>
    ${fontCss}
    .t-reg { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; font-weight: 400; }
    .t-bold { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; font-weight: 700; }
    ${styles}
    @media (prefers-reduced-motion: reduce) {
      * { animation: none !important; transition: none !important; }
      .rm-show { opacity: 1 !important; transform: none !important; }
      .rm-hide { opacity: 0 !important; }
    }
  </style>
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="14" fill="${theme.card}" stroke="${theme.border}" />
  ${body}
</svg>
`;
}

function cardHeader(title, subtitle, theme, width, isSample = false) {
  const badge = isSample
    ? `<g transform="translate(${width - 134}, 22)">
         <rect width="98" height="22" rx="6" fill="${theme.tile}" stroke="${theme.border}" />
         <text x="49" y="15" text-anchor="middle" class="t-reg" font-size="11" fill="${theme.secondary}">Sample data</text>
       </g>`
    : '';
  return `
    <rect x="28" y="26" width="10" height="10" rx="2.5" fill="${theme.squares[3]}" />
    <text x="48" y="35.5" class="t-bold" font-size="14" fill="${theme.text}">${esc(title)}</text>
    <text x="${48 + title.length * 8.6 + 14}" y="35.5" class="t-reg" font-size="13" fill="${theme.secondary}">${esc(subtitle)}</text>
    ${badge}
  `;
}

async function renderHeaderCard(config, avatarPixels, mode) {
  const width = 1280;
  const height = 420;
  const theme = getTheme(config, mode);
  const shades = buildSevenShades(theme.squares);
  const emptyColor = theme.squares[0];
  const accent = theme.squares[mode === 'dark' ? 4 : 3];
  const shimmerColor = mode === 'dark' ? '#FFFFFF' : '#FF8A8E';

  // Left: 40x40 portrait
  const gridSize = 40;
  const pitch = 9;
  const sq = 7.2;
  const ox = 36;
  const oy = 30;

  const avatarBgRects = [];
  const avatarFgRects = [];

  for (let y = 0; y < gridSize; y += 1) {
    for (let x = 0; x < gridSize; x += 1) {
      const px = (ox + x * pitch).toFixed(1);
      const py = (oy + y * pitch).toFixed(1);
      avatarBgRects.push(`<rect x="${px}" y="${py}" width="${sq}" height="${sq}" rx="1.6" fill="${emptyColor}" />`);

      const p = avatarPixels ? avatarPixels[y * gridSize + x] : null;
      if (p && p.level !== 0 && typeof p.brightness === 'number') {
        const t = mode === 'light' ? 1 - p.brightness : p.brightness;
        const shadeIdx = Math.max(0, Math.min(6, Math.round(t * 6)));
        const radialDist = Math.hypot(x - 19.5, y - 19.5) / 28;
        const delay = (radialDist * 1.15 + (x / gridSize) * 0.25).toFixed(2);
        const cls = shadeIdx >= 5 ? 'av-sq av-hi rm-show' : 'av-sq rm-show';
        avatarFgRects.push(
          `<rect class="${cls}" x="${px}" y="${py}" width="${sq}" height="${sq}" rx="1.6" fill="${shades[shadeIdx]}" style="animation-delay:${delay}s" />`
        );
      }
    }
  }

  // Right: 5x7 pixel name grid
  const { grid, rows, cols } = renderPixelNameGrid(config.shortName);
  const rightX = 432;
  const nameY = 50;
  const nPitch = Math.floor((width - 36 - rightX) / cols);
  const nSq = Math.max(10, nPitch - 3);

  const nameCells = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const cx = rightX + c * nPitch;
      const cy = nameY + r * nPitch;
      const isChar = grid[r][c];
      const rnd = pseudoRandom(r * 97 + c * 31 + 7);
      const rndLevel = rnd > 0.72 ? 2 : rnd > 0.42 ? 1 : 0;
      const rndFill = theme.squares[rndLevel];
      const noiseDelay = (rnd * 0.18).toFixed(2);

      nameCells.push(`<rect x="${cx}" y="${cy}" width="${nSq}" height="${nSq}" rx="3" fill="${emptyColor}" />`);

      if (isChar) {
        const colDelay = (0.35 + (c / cols) * 1.1 + r * 0.025).toFixed(2);
        const sweepDelay = (1.8 + (c / cols) * 0.8 + r * 0.02).toFixed(2);
        if (rndLevel > 0) {
          nameCells.push(
            `<rect class="nm-noise rm-hide" x="${cx}" y="${cy}" width="${nSq}" height="${nSq}" rx="3" fill="${rndFill}" style="animation-delay:${noiseDelay}s" />`
          );
        }
        nameCells.push(
          `<rect class="nm-on rm-show" x="${cx}" y="${cy}" width="${nSq}" height="${nSq}" rx="3" fill="${accent}" style="animation-delay:${colDelay}s" />`
        );
        nameCells.push(
          `<rect class="nm-sweep rm-hide" x="${cx}" y="${cy}" width="${nSq}" height="${nSq}" rx="3" fill="${shimmerColor}" style="animation-delay:${sweepDelay}s" />`
        );
      } else if (rndLevel > 0) {
        nameCells.push(
          `<rect class="nm-noise rm-hide" x="${cx}" y="${cy}" width="${nSq}" height="${nSq}" rx="3" fill="${rndFill}" style="animation-delay:${noiseDelay}s" />`
        );
      }
    }
  }

  const roleY = nameY + rows * nPitch + 42;
  const locY = roleY + 34;
  const handleText = `@${config.username}  ·  github.com/${config.username}`;

  const styles = `
    .av-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: sqPop ${CYCLE} cubic-bezier(0.34, 1.56, 0.64, 1) infinite both;
    }
    .nm-noise {
      opacity: 0;
      animation: noiseFade ${CYCLE} ease-in-out infinite both;
    }
    .nm-on {
      transform-box: fill-box;
      transform-origin: center;
      animation: nameLight ${CYCLE} cubic-bezier(0.34, 1.56, 0.64, 1) infinite both;
    }
    .nm-sweep {
      opacity: 0;
      animation: softSweep ${CYCLE} ease-in-out infinite both;
    }
    .hd-meta {
      animation: metaSlide ${CYCLE} ease-out infinite both;
    }
    .loc-pulse {
      transform-box: fill-box;
      transform-origin: center;
      animation: locPulse 2.4s ease-in-out infinite;
    }
    @keyframes sqPop {
      0% { opacity: 0; transform: scale(0.25); }
      6% { opacity: 1; transform: scale(1.12); }
      10%, 82% { opacity: 1; transform: scale(1); }
      89%, 100% { opacity: 0; transform: scale(0.35); }
    }
    @keyframes noiseFade {
      0%, 8% { opacity: 0.92; }
      15%, 86% { opacity: 0; }
      93%, 100% { opacity: 0.92; }
    }
    @keyframes nameLight {
      0%, 4% { opacity: 0; transform: scale(0.35); }
      10% { opacity: 1; transform: scale(1.14); }
      14%, 82% { opacity: 1; transform: scale(1); }
      90%, 100% { opacity: 0; transform: scale(0.4); }
    }
    @keyframes softSweep {
      0%, 12% { opacity: 0; }
      16% { opacity: 0.65; }
      22%, 44% { opacity: 0; }
      48% { opacity: 0.45; }
      54%, 100% { opacity: 0; }
    }
    @keyframes metaSlide {
      0%, 5% { opacity: 0; transform: translateY(8px); }
      13%, 82% { opacity: 1; transform: translateY(0); }
      89%, 100% { opacity: 0; transform: translateY(5px); }
    }
    @keyframes locPulse {
      0%, 100% { transform: scale(1); opacity: 1; }
      50% { transform: scale(1.3); opacity: 0.72; }
    }
  `;

  const body = `
    <g>${avatarBgRects.join('')}${avatarFgRects.join('')}</g>
    <g>${nameCells.join('')}</g>
    <g class="hd-meta rm-show" style="animation-delay:0.85s">
      <text x="${rightX}" y="${roleY}" class="t-bold" font-size="18" fill="${theme.text}">${esc(config.role)}</text>
      <rect class="loc-pulse" x="${rightX}" y="${locY - 11}" width="10" height="10" rx="2.5" fill="${accent}" />
      <text x="${rightX + 18}" y="${locY - 1}" class="t-reg" font-size="14" fill="${theme.secondary}">${esc(config.location)}</text>
      <text x="${rightX}" y="${locY + 30}" class="t-reg" font-size="12.5" fill="${theme.secondary}" opacity="0.8">${esc(handleText)}</text>
    </g>
  `;

  return wrapSvg({
    width,
    height,
    mode,
    theme,
    regularText: `${config.location}${handleText}`,
    boldText: config.role,
    styles,
    body,
  });
}

async function renderAboutCard(config, mode) {
  const width = 1280;
  const commits = config.about || [];
  const rowH = 44;
  const startY = 82;
  const height = startY + commits.length * rowH + 22;
  const theme = getTheme(config, mode);
  const accent = theme.squares[mode === 'dark' ? 4 : 3];
  const lineLen = Math.max(40, (commits.length - 1) * rowH);

  let regularText = 'git log --graph(HEAD -> main)';
  const boldText = 'about';

  const rowsSvg = commits
    .map((c, i) => {
      const y = startY + i * rowH;
      const hash = hashSeed(`${c.message}|${c.date}|${i}`);
      const isHead = i === 0;
      const delay = (0.2 + i * 0.28).toFixed(2);
      regularText += hash + c.message + c.date;

      const headRing = isHead
        ? `<rect class="head-ring rm-hide" x="38" y="${y - 13}" width="18" height="18" rx="4.5" stroke="${accent}" stroke-width="1.5" />`
        : '';

      return `
        <g class="commit-row rm-show" style="animation-delay:${delay}s">
          ${headRing}
          <rect x="41" y="${y - 10}" width="12" height="12" rx="3" fill="${isHead ? accent : theme.squares[2]}" stroke="${theme.card}" stroke-width="2" />
          <text x="68" y="${y}" class="t-reg" font-size="13.5" fill="${theme.secondary}">${hash}</text>
          ${isHead ? `<text x="134" y="${y}" class="t-reg" font-size="13.5" fill="${accent}">(HEAD -&gt; main)</text>` : ''}
          <text x="${isHead ? 260 : 134}" y="${y}" class="t-reg" font-size="14" fill="${theme.text}">${esc(c.message)}</text>
          <text x="1244" y="${y}" text-anchor="end" class="t-reg" font-size="13" fill="${theme.secondary}">${esc(c.date)}</text>
        </g>
      `;
    })
    .join('');

  const styles = `
    .branch-line {
      stroke-dasharray: ${lineLen};
      stroke-dashoffset: 0;
      animation: drawBranch ${CYCLE} ease-out infinite both;
    }
    .commit-row {
      animation: rowAppear ${CYCLE} cubic-bezier(0.22, 1, 0.36, 1) infinite both;
    }
    .head-ring {
      opacity: 0;
      transform-box: fill-box;
      transform-origin: center;
      animation: headPing 2.4s ease-out infinite;
    }
    @keyframes drawBranch {
      0% { stroke-dashoffset: ${lineLen}; opacity: 0.3; }
      15%, 84% { stroke-dashoffset: 0; opacity: 1; }
      92%, 100% { stroke-dashoffset: ${lineLen}; opacity: 0.3; }
    }
    @keyframes rowAppear {
      0% { opacity: 0; transform: translateX(-14px); }
      8%, 84% { opacity: 1; transform: translateX(0); }
      91%, 100% { opacity: 0; transform: translateX(8px); }
    }
    @keyframes headPing {
      0% { opacity: 0.85; transform: scale(0.8); }
      75%, 100% { opacity: 0; transform: scale(1.45); }
    }
  `;

  const body = `
    ${cardHeader('about', 'git log --graph', theme, width)}
    <line class="branch-line rm-show" x1="47" y1="${startY - 4}" x2="47" y2="${startY + (commits.length - 1) * rowH - 4}" stroke="${accent}" stroke-width="2.5" stroke-linecap="round" />
    ${rowsSvg}
  `;

  return wrapSvg({ width, height, mode, theme, regularText, boldText, styles, body });
}

async function renderStackCard(config, mode) {
  const width = 1280;
  const tools = (config.stack || []).slice(0, 16);
  const cols = 8;
  const rows = Math.max(1, Math.ceil(tools.length / cols));
  const gap = 16;
  const padX = 36;
  const tileW = Math.floor((width - padX * 2 - gap * (cols - 1)) / cols);
  const tileH = 104;
  const startY = 66;
  const height = startY + rows * tileH + (rows - 1) * gap + 28;
  const theme = getTheme(config, mode);

  const subtitle = `ls ~/stack | wc -l  ${tools.length}`;
  let regularText = subtitle;
  const boldText = 'stack';

  const tilesSvg = tools
    .map((tool, i) => {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const x = padX + c * (tileW + gap);
      const y = startY + r * (tileH + gap);
      const icon = getIcon(tool.slug, mode);
      const delay = (i * 0.075).toFixed(2);
      regularText += tool.name;

      const iconSize = 34;
      const ix = x + (tileW - iconSize) / 2;
      const iy = y + 20;
      const scale = (iconSize / 24).toFixed(4);

      const iconMarkup = icon.strokeOnly
        ? `<g transform="translate(${ix}, ${iy}) scale(${scale})" stroke="${icon.color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${icon.paths.map((d) => `<path d="${d}" />`).join('')}</g>`
        : `<g transform="translate(${ix}, ${iy}) scale(${scale})" fill="${icon.color}"><path d="${icon.path}" /></g>`;

      return `
        <g class="tile-flip rm-show" style="animation-delay:${delay}s">
          <rect x="${x}" y="${y}" width="${tileW}" height="${tileH}" rx="10" fill="${theme.tile}" stroke="${theme.border}" />
          ${iconMarkup}
          <text x="${x + tileW / 2}" y="${y + tileH - 16}" text-anchor="middle" class="t-reg" font-size="12" fill="${theme.text}">${esc(tool.name)}</text>
        </g>
      `;
    })
    .join('');

  const styles = `
    .tile-flip {
      transform-box: fill-box;
      transform-origin: center;
      animation: flipTile ${CYCLE} cubic-bezier(0.34, 1.56, 0.64, 1) infinite both;
    }
    @keyframes flipTile {
      0% { opacity: 0; transform: scaleX(0.06) scaleY(0.9); }
      7% { opacity: 1; transform: scaleX(1.04) scaleY(1.02); }
      11%, 82% { opacity: 1; transform: scaleX(1) scaleY(1); }
      89%, 100% { opacity: 0; transform: scaleX(0.06) scaleY(0.9); }
    }
  `;

  const body = `
    ${cardHeader('stack', subtitle, theme, width)}
    ${tilesSvg}
  `;

  return wrapSvg({ width, height, mode, theme, regularText, boldText, styles, body });
}

async function renderStatsCard(config, data, mode) {
  const width = 630;
  const height = 340;
  const theme = getTheme(config, mode);
  const isSample = Boolean(data.isSample);

  const metrics = [
    { label: 'Commits', value: data.stats.commits },
    { label: 'PRs', value: data.stats.prs },
    { label: 'Issues', value: data.stats.issues },
    { label: 'Stars', value: data.stats.stars },
    { label: 'Repos', value: data.stats.repos },
  ];

  const maxBlocks = 10;
  const blockW = 54;
  const blockH = 14;
  const blockGap = 4;
  const stepY = blockH + blockGap;
  const baseY = 286;
  const startX = 56;
  const colPitch = 116;

  let regularText = 'public activitySample data';
  let boldText = 'stats';

  const towersSvg = metrics
    .map((m, colIdx) => {
      const x = startX + colIdx * colPitch;
      const blocks = m.value <= 0 ? 1 : Math.max(1, Math.min(maxBlocks, Math.round(Math.log10(m.value + 1) * 3.1)));
      const valText = formatNumber(m.value);
      regularText += m.label;
      boldText += valText;

      const blocksMarkup = [];
      for (let b = 0; b < maxBlocks; b += 1) {
        const by = baseY - (b + 1) * stepY;
        blocksMarkup.push(
          `<rect x="${x}" y="${by}" width="${blockW}" height="${blockH}" rx="3" fill="${theme.squares[0]}" opacity="0.45" />`
        );
        if (b < blocks) {
          const shadeIdx = Math.min(4, 1 + Math.floor((b / maxBlocks) * 3.8));
          const delay = (colIdx * 0.14 + b * 0.08).toFixed(2);
          blocksMarkup.push(
            `<rect class="drop-blk rm-show" x="${x}" y="${by}" width="${blockW}" height="${blockH}" rx="3" fill="${theme.squares[shadeIdx]}" style="animation-delay:${delay}s" />`
          );
        }
      }

      const topY = baseY - blocks * stepY - 10;
      const valDelay = (colIdx * 0.14 + blocks * 0.08 + 0.05).toFixed(2);

      return `
        <g>
          ${blocksMarkup.join('')}
          <text class="t-bold stat-val rm-show" x="${x + blockW / 2}" y="${topY}" text-anchor="middle" font-size="14" fill="${theme.text}" style="animation-delay:${valDelay}s">${esc(valText)}</text>
          <text x="${x + blockW / 2}" y="${baseY + 22}" text-anchor="middle" class="t-reg" font-size="12.5" fill="${theme.secondary}">${esc(m.label)}</text>
        </g>
      `;
    })
    .join('');

  const styles = `
    .drop-blk {
      transform-box: fill-box;
      transform-origin: center bottom;
      animation: dropBlock ${CYCLE} cubic-bezier(0.22, 1, 0.36, 1) infinite both;
    }
    .stat-val {
      animation: valFade ${CYCLE} cubic-bezier(0.34, 1.56, 0.64, 1) infinite both;
    }
    @keyframes dropBlock {
      0% { opacity: 0; transform: translateY(-38px) scaleY(1.1); }
      6% { opacity: 1; transform: translateY(0) scaleY(0.86); }
      9%, 82% { opacity: 1; transform: translateY(0) scaleY(1); }
      89%, 100% { opacity: 0; transform: translateY(12px) scaleY(0.9); }
    }
    @keyframes valFade {
      0%, 2% { opacity: 0; transform: translateY(-8px); }
      8%, 82% { opacity: 1; transform: translateY(0); }
      89%, 100% { opacity: 0; transform: translateY(4px); }
    }
  `;

  const body = `
    ${cardHeader('stats', 'public activity', theme, width, isSample)}
    ${towersSvg}
  `;

  return wrapSvg({ width, height, mode, theme, regularText, boldText, styles, body });
}

function allocateHundredSquares(langs) {
  const top = langs.slice(0, 5);
  const restPct = Math.max(0, 100 - top.reduce((s, l) => s + l.percent, 0));
  const items = restPct > 0.5 && langs.length > 5 ? [...top, { name: 'Other', percent: restPct }] : top;

  const total = items.reduce((s, l) => s + l.percent, 0) || 1;
  const scaled = items.map((l) => {
    const exact = (l.percent / total) * 100;
    return { ...l, floor: Math.floor(exact), frac: exact - Math.floor(exact) };
  });

  let remaining = 100 - scaled.reduce((s, l) => s + l.floor, 0);
  const byFrac = [...scaled].sort((a, b) => b.frac - a.frac);
  for (let i = 0; i < remaining; i += 1) {
    byFrac[i % byFrac.length].floor += 1;
  }

  return scaled.filter((l) => l.floor > 0).map((l) => ({ name: l.name, count: l.floor }));
}

async function renderLanguagesCard(config, data, mode) {
  const width = 630;
  const height = 340;
  const theme = getTheme(config, mode);
  const isSample = Boolean(data.isSample);

  const langPalette =
    mode === 'dark'
      ? ['#FF5A5E', '#E1141A', '#F08A80', '#D97757', '#B08968', '#7A5E5A']
      : ['#E1141A', '#9A0B10', '#F08A80', '#C85A32', '#9C6644', '#7A5E5A'];

  const buckets = allocateHundredSquares(data.languages || []);
  const cells = [];
  buckets.forEach((b, bIdx) => {
    const color = langPalette[bIdx % langPalette.length];
    for (let k = 0; k < b.count; k += 1) {
      cells.push({ color });
    }
  });
  while (cells.length < 100) {
    cells.push({ color: theme.squares[0] });
  }

  const sq = 18;
  const gap = 4;
  const pitch = sq + gap;
  const ox = 36;
  const oy = 82;

  const gridSvg = cells
    .slice(0, 100)
    .map((cell, idx) => {
      const r = Math.floor(idx / 10);
      const c = idx % 10;
      const x = ox + c * pitch;
      const y = oy + r * pitch;
      const delay = ((r + c) * 0.055 + idx * 0.005).toFixed(2);
      return `
        <rect x="${x}" y="${y}" width="${sq}" height="${sq}" rx="4" fill="${theme.squares[0]}" />
        <rect class="lang-sq rm-show" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="4" fill="${cell.color}" style="animation-delay:${delay}s" />
      `;
    })
    .join('');

  let regularText = '1% per squareSample data';
  const boldText = 'languages';

  const legendSvg = buckets
    .map((b, idx) => {
      const ly = 96 + idx * 35;
      const color = langPalette[idx % langPalette.length];
      const pctText = `${b.count}%`;
      regularText += b.name + pctText;
      const delay = (0.2 + idx * 0.14).toFixed(2);
      return `
        <g class="legend-row rm-show" style="animation-delay:${delay}s">
          <rect x="292" y="${ly - 12}" width="14" height="14" rx="3.5" fill="${color}" />
          <text x="316" y="${ly}" class="t-reg" font-size="13.5" fill="${theme.text}">${esc(b.name)}</text>
          <text x="594" y="${ly}" text-anchor="end" class="t-reg" font-size="13.5" fill="${theme.secondary}">${esc(pctText)}</text>
        </g>
      `;
    })
    .join('');

  const styles = `
    .lang-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: langPop ${CYCLE} cubic-bezier(0.34, 1.56, 0.64, 1) infinite both;
    }
    .legend-row {
      animation: legFade ${CYCLE} ease-out infinite both;
    }
    @keyframes langPop {
      0% { opacity: 0; transform: scale(0.25); }
      6% { opacity: 1; transform: scale(1.16); }
      10%, 82% { opacity: 1; transform: scale(1); }
      89%, 100% { opacity: 0; transform: scale(0.25); }
    }
    @keyframes legFade {
      0% { opacity: 0; transform: translateX(12px); }
      8%, 82% { opacity: 1; transform: translateX(0); }
      89%, 100% { opacity: 0; transform: translateX(6px); }
    }
  `;

  const body = `
    ${cardHeader('languages', '1% per square', theme, width, isSample)}
    ${gridSvg}
    ${legendSvg}
  `;

  return wrapSvg({ width, height, mode, theme, regularText, boldText, styles, body });
}

async function renderStreakCard(config, data, mode) {
  const width = 1280;
  const height = 310;
  const theme = getTheme(config, mode);
  const isSample = Boolean(data.isSample);
  const cal = data.calendar;
  const weeks = (cal.weeks || []).slice(-53);

  const sq = 13.5;
  const gap = 3.5;
  const pitch = sq + gap;
  const ox = 36;
  const oy = 96;

  const levelMap = {
    NONE: 0,
    FIRST_QUARTILE: 1,
    SECOND_QUARTILE: 2,
    THIRD_QUARTILE: 3,
    FOURTH_QUARTILE: 4,
  };

  const streakStart = cal.longestStreak?.start;
  const streakEnd = cal.longestStreak?.end;
  const peakColor = mode === 'dark' ? '#FF5A5E' : '#E1141A';

  let streakDayIndex = 0;
  const monthsSvg = [];
  let lastMonth = '';

  const cellsSvg = [];
  weeks.forEach((week, wIdx) => {
    const firstDay = week.contributionDays?.[0];
    if (firstDay) {
      const m = new Date(`${firstDay.date}T00:00:00Z`).toLocaleDateString('en-US', {
        month: 'short',
        timeZone: 'UTC',
      });
      if (m !== lastMonth && wIdx < weeks.length - 1) {
        lastMonth = m;
        monthsSvg.push(
          `<text x="${(ox + wIdx * pitch).toFixed(1)}" y="${oy - 12}" class="t-reg" font-size="11" fill="${theme.secondary}">${m}</text>`
        );
      }
    }

    (week.contributionDays || []).forEach((day, dIdx) => {
      const x = (ox + wIdx * pitch).toFixed(1);
      const y = (oy + dIdx * pitch).toFixed(1);
      const lvl = levelMap[day.contributionLevel] ?? (day.contributionCount > 0 ? 2 : 0);
      const inLongest = streakStart && streakEnd && day.date >= streakStart && day.date <= streakEnd;
      const yearDelay = (wIdx * 0.02 + dIdx * 0.015).toFixed(2);

      cellsSvg.push(`<rect x="${x}" y="${y}" width="${sq}" height="${sq}" rx="3" fill="${theme.squares[0]}" />`);
      if (lvl > 0) {
        cellsSvg.push(
          `<rect class="yr-sq rm-show" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="3" fill="${theme.squares[lvl]}" style="animation-delay:${yearDelay}s" />`
        );
      }
      if (inLongest) {
        const sDelay = (1.35 + streakDayIndex * 0.045).toFixed(2);
        streakDayIndex += 1;
        cellsSvg.push(
          `<rect class="st-sq rm-show" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="3" fill="${peakColor}" style="animation-delay:${sDelay}s" />`
        );
      }
    });
  });

  const panelX = 964;
  const totalStr = formatNumber(cal.totalContributions);
  const longestStr = `${cal.longestStreak?.count || 0} days`;
  const currentStr = `${cal.currentStreak?.count || 0} days`;
  const longestRange = streakStart ? `${formatShortDate(streakStart)} - ${formatShortDate(streakEnd)}` : '—';
  const currentRange = cal.currentStreak?.start
    ? `${formatShortDate(cal.currentStreak.start)} - ${formatShortDate(cal.currentStreak.end)}`
    : 'No active streak';

  const regularText = `52 weeks of contributionsJanFebMarAprMayJunJulAugSepOctNovDecTotal contributionsLongest streakCurrent streakpast year${longestRange}${currentRange}LessMoreLongest streak highlightedSample data`;
  const boldText = `streak${totalStr}${longestStr}${currentStr}`;

  const legendX = 36;
  const legendY = 258;
  const legendSwatches = theme.squares
    .map((c, idx) => `<rect x="${legendX + 40 + idx * 17}" y="${legendY - 10}" width="13" height="13" rx="3" fill="${c}" />`)
    .join('');

  const styles = `
    .yr-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: yrPop ${CYCLE} ease-out infinite both;
    }
    .st-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: streakLight ${CYCLE} cubic-bezier(0.34, 1.56, 0.64, 1) infinite both;
    }
    .st-panel {
      animation: panelIn ${CYCLE} ease-out infinite both;
    }
    @keyframes yrPop {
      0% { opacity: 0; transform: scale(0.3); }
      6%, 82% { opacity: 1; transform: scale(1); }
      89%, 100% { opacity: 0; transform: scale(0.3); }
    }
    @keyframes streakLight {
      0%, 4% { opacity: 0; transform: scale(0.35); }
      10% { opacity: 1; transform: scale(1.26); }
      15%, 44% { opacity: 1; transform: scale(1.06); }
      48% { opacity: 1; transform: scale(1.2); }
      52%, 82% { opacity: 1; transform: scale(1.06); }
      89%, 100% { opacity: 0; transform: scale(0.4); }
    }
    @keyframes panelIn {
      0% { opacity: 0; transform: translateX(10px); }
      10%, 82% { opacity: 1; transform: translateX(0); }
      89%, 100% { opacity: 0; transform: translateX(6px); }
    }
  `;

  const body = `
    ${cardHeader('streak', '52 weeks of contributions', theme, width, isSample)}
    ${monthsSvg.join('')}
    ${cellsSvg.join('')}
    <text x="${legendX}" y="${legendY}" class="t-reg" font-size="11.5" fill="${theme.secondary}">Less</text>
    ${legendSwatches}
    <text x="${legendX + 132}" y="${legendY}" class="t-reg" font-size="11.5" fill="${theme.secondary}">More</text>
    <rect x="${legendX + 190}" y="${legendY - 10}" width="13" height="13" rx="3" fill="${peakColor}" />
    <text x="${legendX + 210}" y="${legendY}" class="t-reg" font-size="11.5" fill="${theme.secondary}">Longest streak highlighted</text>

    <g class="st-panel rm-show" style="animation-delay:0.45s">
      <rect x="${panelX}" y="76" width="280" height="196" rx="10" fill="${theme.tile}" stroke="${theme.border}" />
      <text x="${panelX + 20}" y="104" class="t-reg" font-size="11.5" fill="${theme.secondary}">Total contributions</text>
      <text x="${panelX + 20}" y="128" class="t-bold" font-size="22" fill="${theme.text}">${esc(totalStr)}</text>
      <text x="${panelX + 260}" y="126" text-anchor="end" class="t-reg" font-size="11" fill="${theme.secondary}">past year</text>
      <line x1="${panelX + 20}" y1="142" x2="${panelX + 260}" y2="142" stroke="${theme.border}" />

      <text x="${panelX + 20}" y="164" class="t-reg" font-size="11.5" fill="${theme.secondary}">Longest streak</text>
      <text x="${panelX + 20}" y="187" class="t-bold" font-size="18" fill="${peakColor}">${esc(longestStr)}</text>
      <text x="${panelX + 260}" y="186" text-anchor="end" class="t-reg" font-size="11" fill="${theme.secondary}">${esc(longestRange)}</text>
      <line x1="${panelX + 20}" y1="201" x2="${panelX + 260}" y2="201" stroke="${theme.border}" />

      <text x="${panelX + 20}" y="223" class="t-reg" font-size="11.5" fill="${theme.secondary}">Current streak</text>
      <text x="${panelX + 20}" y="246" class="t-bold" font-size="18" fill="${theme.text}">${esc(currentStr)}</text>
      <text x="${panelX + 260}" y="245" text-anchor="end" class="t-reg" font-size="11" fill="${theme.secondary}">${esc(currentRange)}</text>
    </g>
  `;

  return wrapSvg({ width, height, mode, theme, regularText, boldText, styles, body });
}

async function renderProjectsHeaderCard(config, mode) {
  const width = 1280;
  const height = 64;
  const theme = getTheme(config, mode);
  const count = (config.projects || []).length;
  const subtitle = `featured repositories (${count})`;

  const accent = theme.squares[mode === 'dark' ? 4 : 3];
  const dots = Array.from({ length: 8 }, (_, i) => {
    const x = width - 36 - (8 - i) * 14;
    const delay = (i * 0.08).toFixed(2);
    const fill = i >= 5 ? accent : theme.squares[Math.min(3, 1 + Math.floor(i / 2))];
    return `<rect class="ph-sq rm-show" x="${x}" y="27" width="10" height="10" rx="2.5" fill="${fill}" style="animation-delay:${delay}s" />`;
  }).join('');

  const styles = `
    .ph-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: phPop ${CYCLE} cubic-bezier(0.34, 1.56, 0.64, 1) infinite both;
    }
    @keyframes phPop {
      0% { opacity: 0.12; transform: scale(0.4); }
      9% { opacity: 1; transform: scale(1.18); }
      14%, 82% { opacity: 1; transform: scale(1); }
      90%, 100% { opacity: 0.12; transform: scale(0.4); }
    }
  `;

  const body = `
    ${cardHeader('projects', subtitle, theme, width)}
    ${dots}
  `;

  return wrapSvg({ width, height, mode, theme, regularText: subtitle, boldText: 'projects', styles, body });
}

async function renderProjectCard(config, project, index, mode) {
  const width = 630;
  const height = 192;
  const theme = getTheme(config, mode);
  const accent = theme.squares[mode === 'dark' ? 4 : 3];
  const lines = wrapText(project.description, 66, 2);
  const tags = (project.tags || []).slice(0, 3);

  let regularText = `${lines.join('')}${project.language || ''}↗`;
  const boldText = project.name;

  let tagX = 594;
  const tagsSvg = [...tags]
    .reverse()
    .map((tag, tIdx) => {
      regularText += tag;
      const w = Math.max(54, tag.length * 7.4 + 18);
      tagX -= w;
      const tDelay = (index * 0.16 + 0.35 + (tags.length - 1 - tIdx) * 0.1).toFixed(2);
      const markup = `
        <g class="pj-tag rm-show" style="animation-delay:${tDelay}s">
          <rect x="${tagX}" y="138" width="${w}" height="24" rx="6" fill="${theme.tile}" stroke="${theme.border}" />
          <text x="${tagX + w / 2}" y="154" text-anchor="middle" class="t-reg" font-size="11.5" fill="${theme.secondary}">${esc(tag)}</text>
        </g>
      `;
      tagX -= 8;
      return markup;
    })
    .join('');

  const cornerSquares = [0, 1, 2, 3]
    .map((k) => {
      const delay = (index * 0.15 + k * 0.08).toFixed(2);
      const fill = k === 3 ? accent : theme.squares[k];
      return `<rect class="pj-sq rm-show" x="${532 + k * 14}" y="30" width="10" height="10" rx="2.5" fill="${fill}" style="animation-delay:${delay}s" />`;
    })
    .join('');

  const styles = `
    .pj-body { animation: pjFade ${CYCLE} ease-out infinite both; animation-delay: ${(index * 0.15).toFixed(2)}s; }
    .pj-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: pjPop ${CYCLE} cubic-bezier(0.34, 1.56, 0.64, 1) infinite both;
    }
    .pj-tag { animation: pjTag ${CYCLE} ease-out infinite both; }
    @keyframes pjFade {
      0% { opacity: 0; transform: translateY(10px); }
      9%, 82% { opacity: 1; transform: translateY(0); }
      89%, 100% { opacity: 0; transform: translateY(5px); }
    }
    @keyframes pjPop {
      0% { opacity: 0; transform: scale(0.3); }
      8% { opacity: 1; transform: scale(1.22); }
      12%, 82% { opacity: 1; transform: scale(1); }
      89%, 100% { opacity: 0; transform: scale(0.3); }
    }
    @keyframes pjTag {
      0% { opacity: 0; transform: translateX(10px); }
      8%, 82% { opacity: 1; transform: translateX(0); }
      89%, 100% { opacity: 0; transform: translateX(5px); }
    }
  `;

  const body = `
    <g class="pj-body rm-show">
      <rect x="28" y="29" width="12" height="12" rx="3" fill="${accent}" />
      <text x="50" y="40" class="t-bold" font-size="16" fill="${theme.text}">${esc(project.name)}</text>
      ${cornerSquares}
      <text x="598" y="40" text-anchor="end" class="t-reg" font-size="15" fill="${theme.secondary}">↗</text>

      <text x="28" y="80" class="t-reg" font-size="13" fill="${theme.secondary}">${esc(lines[0] || '')}</text>
      ${lines[1] ? `<text x="28" y="102" class="t-reg" font-size="13" fill="${theme.secondary}">${esc(lines[1])}</text>` : ''}

      <rect x="28" y="145" width="10" height="10" rx="2.5" fill="${accent}" />
      <text x="46" y="154" class="t-reg" font-size="12.5" fill="${theme.text}">${esc(project.language || 'Code')}</text>
      ${tagsSvg}
    </g>
  `;

  return wrapSvg({ width, height, mode, theme, regularText, boldText, styles, body });
}

async function renderLinkCard(config, link, index, mode) {
  const width = 300;
  const height = 88;
  const theme = getTheme(config, mode);
  const accent = theme.squares[mode === 'dark' ? 4 : 3];
  const icon = getIcon(link.slug, mode);
  const scale = (26 / 24).toFixed(4);

  const iconMarkup = icon.strokeOnly
    ? `<g transform="translate(31, 31) scale(${scale})" stroke="${icon.color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${icon.paths.map((d) => `<path d="${d}" />`).join('')}</g>`
    : `<g transform="translate(31, 31) scale(${scale})" fill="${icon.color}"><path d="${icon.path}" /></g>`;

  const delay = (index * 0.14).toFixed(2);
  const styles = `
    .lk-wrap { animation: lkPop ${CYCLE} cubic-bezier(0.34, 1.56, 0.64, 1) infinite both; animation-delay: ${delay}s; }
    .lk-dot {
      transform-box: fill-box;
      transform-origin: center;
      animation: lkPulse 2.4s ease-in-out infinite;
      animation-delay: ${delay}s;
    }
    @keyframes lkPop {
      0% { opacity: 0; transform: translateY(10px) scale(0.96); }
      9%, 82% { opacity: 1; transform: translateY(0) scale(1); }
      89%, 100% { opacity: 0; transform: translateY(5px) scale(0.97); }
    }
    @keyframes lkPulse {
      0%, 100% { transform: scale(1); opacity: 1; }
      50% { transform: scale(1.28); opacity: 0.65; }
    }
  `;

  const body = `
    <g class="lk-wrap rm-show">
      <rect x="20" y="20" width="48" height="48" rx="10" fill="${theme.tile}" stroke="${theme.border}" />
      ${iconMarkup}
      <text x="84" y="41" class="t-bold" font-size="15" fill="${theme.text}">${esc(link.name)}</text>
      <text x="84" y="60" class="t-reg" font-size="12" fill="${theme.secondary}">${esc(link.label || '')}</text>
      <rect class="lk-dot" x="268" y="39" width="10" height="10" rx="2.5" fill="${accent}" />
    </g>
  `;

  return wrapSvg({
    width,
    height,
    mode,
    theme,
    regularText: link.label || '',
    boldText: link.name,
    styles,
    body,
  });
}

async function renderFooterCard(config, mode) {
  const width = 1280;
  const height = 116;
  const theme = getTheme(config, mode);
  const accent = theme.squares[mode === 'dark' ? 4 : 3];

  const promptText = '$ git push origin main';
  const statusText = 'Everything up-to-date';
  const count = 34;
  const ox = 36;
  const oy = 64;
  const sq = 18;
  const gap = 6;

  const barsSvg = Array.from({ length: count }, (_, i) => {
    const x = ox + i * (sq + gap);
    const delay = (0.2 + i * 0.045).toFixed(2);
    const shade = i > count - 6 ? accent : theme.squares[Math.min(3, 1 + Math.floor((i / count) * 3))];
    return `
      <rect x="${x}" y="${oy}" width="${sq}" height="${sq}" rx="3.5" fill="${theme.squares[0]}" />
      <rect class="ft-sq rm-show" x="${x}" y="${oy}" width="${sq}" height="${sq}" rx="3.5" fill="${shade}" style="animation-delay:${delay}s" />
    `;
  }).join('');

  const styles = `
    .ft-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: ftFill ${CYCLE} cubic-bezier(0.34, 1.56, 0.64, 1) infinite both;
    }
    .ft-done {
      animation: ftDone ${CYCLE} ease-out infinite both;
    }
    .ft-cursor {
      animation: ftBlink 1s steps(2, start) infinite;
    }
    @keyframes ftFill {
      0% { opacity: 0; transform: scale(0.3); }
      5% { opacity: 1; transform: scale(1.18); }
      9%, 82% { opacity: 1; transform: scale(1); }
      89%, 100% { opacity: 0; transform: scale(0.35); }
    }
    @keyframes ftDone {
      0%, 14% { opacity: 0; transform: translateX(-10px); }
      20%, 82% { opacity: 1; transform: translateX(0); }
      89%, 100% { opacity: 0; transform: translateX(-4px); }
    }
    @keyframes ftBlink {
      0%, 100% { opacity: 1; }
      50% { opacity: 0; }
    }
  `;

  const body = `
    <rect x="36" y="30" width="10" height="10" rx="2.5" fill="${accent}" />
    <text x="56" y="39.5" class="t-reg" font-size="14" fill="${theme.text}">${esc(promptText)}</text>
    <rect class="ft-cursor" x="${56 + promptText.length * 8.6 + 6}" y="27" width="8" height="15" rx="1.5" fill="${accent}" />
    ${barsSvg}
    <text class="t-bold ft-done rm-show" x="${ox + count * (sq + gap) + 18}" y="${oy + 14}" font-size="14" fill="${accent}">${esc(statusText)}</text>
  `;

  return wrapSvg({
    width,
    height,
    mode,
    theme,
    regularText: promptText,
    boldText: statusText,
    styles,
    body,
  });
}

function buildPicture(baseName, alt, widthAttr) {
  return `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${baseName}-dark.svg" /><img src="profile/cards/${baseName}-light.svg" alt="${esc(alt)}" width="${widthAttr}" /></picture>`;
}

function buildReadme(config) {
  const projects = (config.projects || []).slice(0, 4);
  const links = (config.links || []).slice(0, 4);

  const projectRows = [];
  for (let i = 0; i < projects.length; i += 2) {
    const pair = projects.slice(i, i + 2).map((p, offset) => {
      const idx = i + offset + 1;
      return `  <a href="${esc(p.url)}">${buildPicture(`project-${idx}`, `${p.name} repository card`, '49%')}</a>`;
    });
    projectRows.push(`<p align="center">\n${pair.join('\n')}\n</p>`);
  }

  const linkRow = `<p align="center">\n${links
    .map((l, idx) => `  <a href="${esc(l.url)}">${buildPicture(`link-${idx + 1}`, `${l.name} link`, '23%')}</a>`)
    .join('\n')}\n</p>`;

  return `<p align="center">
  ${buildPicture('header', `${config.shortName} GitHub profile header`, '100%')}
</p>

<p align="center">
  ${buildPicture('about', 'About git log', '100%')}
</p>

<p align="center">
  ${buildPicture('stack', 'Tech stack', '100%')}
</p>

<p align="center">
  ${buildPicture('stats', 'GitHub stats', '49%')}
  ${buildPicture('languages', 'Top languages', '49%')}
</p>

<p align="center">
  ${buildPicture('streak', 'Contribution streak', '100%')}
</p>

<p align="center">
  ${buildPicture('projects-header', 'Featured projects', '100%')}
</p>

${projectRows.join('\n\n')}

${linkRow}

<p align="center">
  ${buildPicture('footer', 'Git push footer', '100%')}
</p>
`;
}

async function main() {
  const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
  let data;
  try {
    const raw = await fs.readFile(DATA_PATH, 'utf8');
    data = JSON.parse(raw);
    data.isSample = false;
  } catch {
    data = buildSampleData(config);
  }

  const avatarPath = path.resolve(ROOT, config.avatar || 'profile/avatar.jpg');
  const avatarPixels = await buildAvatarGrid(avatarPath, 40);

  await fs.mkdir(CARDS_DIR, { recursive: true });

  const jobs = [];
  for (const mode of ['light', 'dark']) {
    jobs.push({ name: `header-${mode}.svg`, promise: renderHeaderCard(config, avatarPixels, mode) });
    jobs.push({ name: `about-${mode}.svg`, promise: renderAboutCard(config, mode) });
    jobs.push({ name: `stack-${mode}.svg`, promise: renderStackCard(config, mode) });
    jobs.push({ name: `stats-${mode}.svg`, promise: renderStatsCard(config, data, mode) });
    jobs.push({ name: `languages-${mode}.svg`, promise: renderLanguagesCard(config, data, mode) });
    jobs.push({ name: `streak-${mode}.svg`, promise: renderStreakCard(config, data, mode) });
    jobs.push({ name: `projects-header-${mode}.svg`, promise: renderProjectsHeaderCard(config, mode) });

    (config.projects || []).slice(0, 4).forEach((proj, idx) => {
      jobs.push({
        name: `project-${idx + 1}-${mode}.svg`,
        promise: renderProjectCard(config, proj, idx, mode),
      });
    });

    (config.links || []).slice(0, 4).forEach((lnk, idx) => {
      jobs.push({
        name: `link-${idx + 1}-${mode}.svg`,
        promise: renderLinkCard(config, lnk, idx, mode),
      });
    });

    jobs.push({ name: `footer-${mode}.svg`, promise: renderFooterCard(config, mode) });
  }

  const results = await Promise.all(jobs.map(async (j) => ({ name: j.name, svg: await j.promise })));
  await Promise.all(
    results.map((r) => fs.writeFile(path.join(CARDS_DIR, r.name), r.svg, 'utf8'))
  );

  const readme = buildReadme(config);
  await fs.writeFile(path.join(ROOT, 'README.md'), readme, 'utf8');

  console.log(`Rendered ${results.length} SVG cards (${data.isSample ? 'sample data' : 'real GitHub data'}) and updated README.md`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
