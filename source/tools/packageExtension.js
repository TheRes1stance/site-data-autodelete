import fs from 'node:fs';
import path from 'node:path';
import { ZipArchive } from 'archiver';
import * as DIR from './directories.js';

const packageJson = JSON.parse(
  fs.readFileSync(path.resolve('package.json'), 'utf-8'),
);

const sourceDir = path.resolve(DIR.DIST, 'chrome');

if (!fs.existsSync(sourceDir) || !fs.statSync(sourceDir).isDirectory()) {
  throw new Error(`Build directory does not exist: ${sourceDir}`);
}

fs.mkdirSync(DIR.BUILDS, { recursive: true });

const filename = `Site-Data-AutoDelete_${packageJson.version}_Chrome.zip`;
const outputPath = path.resolve(DIR.BUILDS, filename);

await new Promise((resolve, reject) => {
  const output = fs.createWriteStream(outputPath);
  const archive = new ZipArchive({ zlib: { level: 9 } });

  output.on('close', resolve);
  output.on('error', reject);
  archive.on('error', reject);

  archive.pipe(output);
  archive.directory(sourceDir, false);
  archive.finalize();
});

console.log(`Created ${outputPath}`);
