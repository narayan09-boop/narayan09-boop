import * as simpleIcons from 'simple-icons';

const BY_SLUG = new Map();
for (const key of Object.keys(simpleIcons)) {
  const icon = simpleIcons[key];
  if (icon && typeof icon === 'object' && icon.slug && icon.path) {
    BY_SLUG.set(icon.slug.toLowerCase(), icon);
  }
}

const FALLBACK_ICONS = {
  linkedin: {
    hex: '0A66C2',
    path: 'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z',
  },
  vscode: {
    hex: '007ACC',
    path: 'M23.15 2.587L18.21.21a1.494 1.494 0 0 0-1.705.29l-9.46 8.63-4.12-3.128a.999.999 0 0 0-1.276.057L.327 7.261A1 1 0 0 0 .326 8.74L3.899 12 .326 15.26a1 1 0 0 0 .001 1.479L1.65 17.94a.999.999 0 0 0 1.276.057l4.12-3.128 9.46 8.63a1.492 1.492 0 0 0 1.704.29l4.942-2.377A1.5 1.5 0 0 0 24 20.06V3.939a1.5 1.5 0 0 0-.85-1.352zm-5.146 14.861L10.826 12l7.178-5.448v10.896z',
  },
  default: {
    hex: 'E1141A',
    strokeOnly: true,
    paths: [
      'M8 7L3 12l5 5',
      'M16 7l5 5-5 5',
      'M14 4l-4 16',
    ],
  },
};

function hexLuminance(hex) {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

export function getIcon(slug, mode) {
  const key = (slug || '').toLowerCase().trim();
  const found = BY_SLUG.get(key) || FALLBACK_ICONS[key] || FALLBACK_ICONS.default;
  let color = `#${found.hex}`;
  const lum = hexLuminance(found.hex);

  if (mode === 'dark' && lum < 0.22) {
    color = '#FBF3EC';
  } else if (mode === 'light' && lum > 0.88) {
    color = '#1E0B0C';
  }

  return {
    color,
    path: found.path || null,
    paths: found.paths || null,
    strokeOnly: Boolean(found.strokeOnly),
  };
}
