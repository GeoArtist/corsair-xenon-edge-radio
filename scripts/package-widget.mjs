import { cpSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildZipArchive, collectFiles } from './lib/zip.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const stationsFile = path.join(repoRoot, 'stations.json');
const templateDir = path.join(repoRoot, 'src', 'template');
const resourcesSrcDir = path.join(repoRoot, 'src', 'resources');
const distDir = path.join(repoRoot, 'dist');
const widgetBuildDir = path.join(distDir, 'widget');
const outPackage = path.join(distDir, 'xeneon-edge-radio.icuewidget');

const TWO_PART_TLDS = new Set([
  'co.uk',
  'org.uk',
  'ac.uk',
  'com.pl',
  'net.pl',
  'org.pl',
  'com.au',
  'com.br',
  'co.jp',
]);

function getBaseDomain(hostName) {
  const h = hostName.toLowerCase().replace(/\.+$/, '');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return h;
  const parts = h.split('.');
  if (parts.length <= 2) return h;
  const lastTwo = `${parts.at(-2)}.${parts.at(-1)}`;
  return TWO_PART_TLDS.has(lastTwo) && parts.length >= 3 ? `${parts.at(-3)}.${lastTwo}` : lastTwo;
}

function validateStrictXmlHead(html) {
  if (!html.startsWith('<!DOCTYPE html>')) {
    throw new Error('index.html must start with uppercase <!DOCTYPE html> for iCUE import.');
  }
  const headMatch = /<head>[\s\S]*?<\/head>/.exec(html);
  if (!headMatch) {
    throw new Error('Could not find <head>...</head> in index.html.');
  }
  const unclosedVoid = /<(meta|link)\b[^>]*?(?<!\/)>/i.exec(headMatch[0]);
  if (unclosedVoid) {
    throw new Error(`Unclosed void tag in <head> (iCUE requires strict XML): ${unclosedVoid[0]}`);
  }
}

function collectAllowedDomains(stations) {
  const domains = new Set();
  for (const st of stations) {
    for (const streamUrl of st.streams ?? []) {
      domains.add(getBaseDomain(new URL(streamUrl).hostname));
    }
    if (st.nowPlaying?.url) {
      domains.add(getBaseDomain(new URL(st.nowPlaying.url).hostname));
    }
    if (st.nowPlaying?.fallbackUrl) {
      domains.add(getBaseDomain(new URL(st.nowPlaying.fallbackUrl).hostname));
    }
  }
  return Array.from(domains);
}

function assertCompiledArtifacts() {
  const required = [
    path.join(widgetBuildDir, 'scripts', 'app.js'),
    path.join(widgetBuildDir, 'styles', 'style.css'),
  ];
  for (const file of required) {
    if (!statSync(file, { throwIfNoEntry: false })) {
      throw new Error(
        `Missing compiled artifact ${path.relative(repoRoot, file)}. Run \`vp build\` first.`,
      );
    }
  }
}

function syncWidgetAssets(stations, domains) {
  mkdirSync(path.join(widgetBuildDir, 'scripts'), { recursive: true });
  mkdirSync(path.join(widgetBuildDir, 'resources'), { recursive: true });

  const indexHtml = readFileSync(path.join(templateDir, 'index.html'), 'utf8');
  validateStrictXmlHead(indexHtml);
  writeFileSync(path.join(widgetBuildDir, 'index.html'), indexHtml, 'utf8');
  cpSync(resourcesSrcDir, path.join(widgetBuildDir, 'resources'), { recursive: true });

  const stationsJs =
    '// Auto-generated from stations.json by scripts/package-widget.mjs\n' +
    `window.RADIO_STATIONS = ${JSON.stringify(stations, null, 2)};\n`;
  writeFileSync(path.join(widgetBuildDir, 'scripts', 'stations-config.js'), stationsJs, 'utf8');

  const manifest = JSON.parse(readFileSync(path.join(templateDir, 'manifest.json'), 'utf8'));
  manifest.permissions = [
    { type: 'speaker' },
    ...domains.map((domain) => ({ type: 'url', domain })),
  ];
  writeFileSync(
    path.join(widgetBuildDir, 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8',
  );
  return manifest;
}

function main() {
  const stationsConfig = JSON.parse(readFileSync(stationsFile, 'utf8'));
  if (!Array.isArray(stationsConfig.stations) || stationsConfig.stations.length === 0) {
    throw new Error("stations.json must contain a non-empty 'stations' array.");
  }

  assertCompiledArtifacts();
  const domains = collectAllowedDomains(stationsConfig.stations);
  const manifest = syncWidgetAssets(stationsConfig.stations, domains);

  rmSync(outPackage, { force: true });
  const archiveFiles = collectFiles(widgetBuildDir);
  writeFileSync(outPackage, buildZipArchive(archiveFiles));

  console.log(
    `Synced ${stationsConfig.stations.length} station(s) and ${domains.length} domain(s) from stations.json.`,
  );
  console.log(`Built package (v${manifest.version}): ${outPackage}`);
  for (const f of archiveFiles) {
    console.log(`  - ${f.rel} (${statSync(f.full).size} bytes)`);
  }
}

main();
