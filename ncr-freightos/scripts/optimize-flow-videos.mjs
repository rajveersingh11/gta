import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ASSET_FILES = [
  { id: 'hero-dispatch', filename: 'hero-dispatch-loop.mp4', stripAudio: true },
  { id: 'bolt-seal-sop', filename: 'bolt-seal-sop.mp4', stripAudio: false },
  { id: 'leak-test-sop', filename: 'leak-test-sop.mp4', stripAudio: false },
  { id: 'driver-dock-guide', filename: 'driver-dock-guide.mp4', stripAudio: false },
];

function printUsage() {
  console.log(`NCR FreightOS — FFmpeg Web Optimizer for Google Flow Exports

Usage:
  node scripts/optimize-flow-videos.mjs [options]

Options:
  --input-dir=<dir>    Folder containing raw Flow exports (.mp4/.mov/.webm) [default: .data/flow-raw]
  --input=<file>       Optimize a single raw video file (requires --asset=<id>)
  --asset=<id|all>     Asset ID (${ASSET_FILES.map((a) => a.id).join(', ')}, or all) [default: all]
  --help               Show this help message
`);
}

function checkFfmpeg() {
  const res = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' });
  if (res.status !== 0) {
    throw new Error('ffmpeg executable not found on PATH.');
  }
}

function optimizeFile(inputPath, outputPath, stripAudio) {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const args = [
    '-y',
    '-i',
    inputPath,
    '-vf',
    "scale='min(1280,iw)':-2",
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-crf',
    '28',
    '-preset',
    'slow',
    '-movflags',
    '+faststart',
  ];
  if (stripAudio) {
    args.push('-an');
  } else {
    args.push('-c:a', 'aac', '-b:a', '96k');
  }
  args.push(outputPath);

  const res = spawnSync('ffmpeg', args, { stdio: 'inherit' });
  if (res.status !== 0) {
    throw new Error(`ffmpeg failed for ${inputPath}`);
  }
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    printUsage();
    return;
  }

  checkFfmpeg();

  const singleInput = args.find((a) => a.startsWith('--input='))?.split('=')[1];
  const inputDir =
    args.find((a) => a.startsWith('--input-dir='))?.split('=')[1] ||
    path.join('.data', 'flow-raw');
  const assetArg = args.find((a) => a.startsWith('--asset='))?.split('=')[1] || 'all';

  if (singleInput) {
    const spec = ASSET_FILES.find((a) => a.id === assetArg);
    if (!spec) {
      throw new Error(`--input requires --asset=<id> (${ASSET_FILES.map((a) => a.id).join(', ')})`);
    }
    if (!fs.existsSync(singleInput)) {
      throw new Error(`Input file not found: ${singleInput}`);
    }
    const outPath = path.join(process.cwd(), 'public', 'videos', spec.filename);
    optimizeFile(singleInput, outPath, spec.stripAudio);
    console.log(`✓ Optimized ${spec.id} -> ${outPath}`);
    return;
  }

  const targets =
    assetArg === 'all' ? ASSET_FILES : ASSET_FILES.filter((a) => a.id === assetArg);
  if (targets.length === 0) {
    throw new Error(`Unknown asset ID "${assetArg}".`);
  }

  let processed = 0;
  for (const spec of targets) {
    const baseName = spec.filename.replace(/\.mp4$/, '');
    const candidates = [
      path.join(process.cwd(), inputDir, spec.filename),
      path.join(process.cwd(), inputDir, `${baseName}.mov`),
      path.join(process.cwd(), inputDir, `${baseName}.webm`),
      path.join(process.cwd(), inputDir, `${spec.id}.mp4`),
    ];
    const found = candidates.find((p) => fs.existsSync(p));
    if (!found) continue;

    const outPath = path.join(process.cwd(), 'public', 'videos', spec.filename);
    optimizeFile(found, outPath, spec.stripAudio);
    const sizeKb = Math.round(fs.statSync(outPath).size / 1024);
    console.log(`✓ Optimized ${spec.id} -> public/videos/${spec.filename} (${sizeKb} KB)`);
    processed++;
  }

  if (processed === 0) {
    console.log(
      `No raw Flow videos found in ${inputDir}. Place raw exports named ${ASSET_FILES.map(
        (a) => a.filename
      ).join(', ')} there or pass --input=<file> --asset=<id>.`
    );
  }
}

main();
