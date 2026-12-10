import {
  cpSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const stationsFile = path.join(repoRoot, 'stations.json');
const templateDir = path.join(repoRoot, 'src', 'template');
const stylesFile = path.join(repoRoot, 'src', 'styles', 'style.css');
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
  if (TWO_PART_TLDS.has(lastTwo) && parts.length >= 3) {
    return `${parts.at(-3)}.${lastTwo}`;
  }
  return lastTwo;
}

function collectFiles(rootDir, currentDir = rootDir) {
  const results = [];
  for (const entry of readdirSync(currentDir)) {
    const full = path.join(currentDir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      results.push(...collectFiles(rootDir, full));
    } else {
      const rel = path.relative(rootDir, full).split(path.sep).join('/');
      results.push({ full, rel });
    }
  }
  return results.sort((a, b) => a.rel.localeCompare(b.rel));
}

function makeCrcTable() {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
}

const CRC_TABLE = makeCrcTable();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipArchive(files) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const raw = readFileSync(file.full);
    const compressed = deflateRawSync(raw, { level: 9 });
    const nameBytes = Buffer.from(file.rel, 'utf8');
    const crc = crc32(raw);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(8, 8); // Deflate
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(raw.length, 22);
    localHeader.writeUInt16LE(nameBytes.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBytes, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(raw.length, 24);
    centralHeader.writeUInt16LE(nameBytes.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBytes);
    offset += localHeader.length + nameBytes.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0);
  endRecord.writeUInt16LE(0, 4);
  endRecord.writeUInt16LE(0, 6);
  endRecord.writeUInt16LE(files.length, 8);
  endRecord.writeUInt16LE(files.length, 10);
  endRecord.writeUInt32LE(centralDir.length, 12);
  endRecord.writeUInt32LE(offset, 16);
  endRecord.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, endRecord]);
}

function validateStrictXmlHead(html) {
  if (!html.startsWith('<!DOCTYPE html>')) {
    throw new Error('index.html must start with uppercase <!DOCTYPE html> for iCUE import.');
  }
  const headMatch = /<head>[\s\S]*?<\/head>/.exec(html);
  if (!headMatch) {
    throw new Error('Could not find <head>...</head> in index.html.');
  }
  const head = headMatch[0];
  const unclosedVoid = /<(meta|link)\b[^>]*?(?<!\/)>/i.exec(head);
  if (unclosedVoid) {
    throw new Error(`Unclosed void tag in <head> (iCUE requires strict XML): ${unclosedVoid[0]}`);
  }
}

function main() {
  const stationsConfig = JSON.parse(readFileSync(stationsFile, 'utf8'));
  if (!Array.isArray(stationsConfig.stations) || stationsConfig.stations.length === 0) {
    throw new Error("stations.json must contain a non-empty 'stations' array.");
  }

  // Ensure compiled app.js exists from `vp build`
  const compiledApp = path.join(widgetBuildDir, 'scripts', 'app.js');
  if (!statSync(compiledApp, { throwIfNoEntry: false })) {
    throw new Error('Missing compiled dist/widget/scripts/app.js. Run `vp build` first.');
  }

  // 1. Copy HTML, CSS, and SVG resources into dist/widget/
  mkdirSync(path.join(widgetBuildDir, 'styles'), { recursive: true });
  mkdirSync(path.join(widgetBuildDir, 'scripts'), { recursive: true });
  mkdirSync(path.join(widgetBuildDir, 'resources'), { recursive: true });

  const indexHtml = readFileSync(path.join(templateDir, 'index.html'), 'utf8');
  validateStrictXmlHead(indexHtml);
  writeFileSync(path.join(widgetBuildDir, 'index.html'), indexHtml, 'utf8');
  cpSync(stylesFile, path.join(widgetBuildDir, 'styles', 'style.css'));
  cpSync(resourcesSrcDir, path.join(widgetBuildDir, 'resources'), { recursive: true });

  // 2. Generate dist/widget/scripts/stations-config.js from stations.json
  const stationsJs =
    '// Auto-generated from stations.json by scripts/package-widget.mjs\n' +
    `window.RADIO_STATIONS = ${JSON.stringify(stationsConfig.stations, null, 2)};\n`;
  writeFileSync(path.join(widgetBuildDir, 'scripts', 'stations-config.js'), stationsJs, 'utf8');

  // 3. Auto-sync manifest.json permissions from stations.json
  const domains = new Set();
  for (const st of stationsConfig.stations) {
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

  const manifest = JSON.parse(readFileSync(path.join(templateDir, 'manifest.json'), 'utf8'));
  manifest.permissions = [
    { type: 'speaker' },
    ...Array.from(domains, (domain) => ({ type: 'url', domain })),
  ];
  writeFileSync(
    path.join(widgetBuildDir, 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8',
  );

  // 4. Package dist/widget/* into dist/xeneon-edge-radio.icuewidget
  rmSync(outPackage, { force: true });
  const archiveFiles = collectFiles(widgetBuildDir);
  const zipBuffer = buildZipArchive(archiveFiles);
  writeFileSync(outPackage, zipBuffer);

  console.log(
    `Synced ${stationsConfig.stations.length} station(s) and ${domains.size} domain(s) from stations.json.`,
  );
  console.log(`Built package (v${manifest.version}): ${outPackage}`);
  for (const f of archiveFiles) {
    console.log(`  - ${f.rel} (${statSync(f.full).size} bytes)`);
  }
}

main();
