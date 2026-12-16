import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';

const ASSETS = [
  {
    id: 'hero-dispatch',
    outputPath: 'public/videos/hero-dispatch-loop.mp4',
    posterPath: 'public/images/hero-container.jpg',
    prompt:
      'Smooth architectural dolly shot at an industrial factory dock in Delhi NCR at dawn. A clean white 20ft closed-body container truck reverses smoothly into a loading bay with soft amber hazard lights, crisp concrete apron, realistic industrial documentary lighting, no text overlays.',
  },
  {
    id: 'bolt-seal-sop',
    outputPath: 'public/videos/bolt-seal-sop.mp4',
    posterPath: 'public/images/bolt-seal-dock.jpg',
    prompt:
      'Documentary close-up at a modern factory loading bay. A gate supervisor closes steel container doors, locks a numbered yellow-and-steel high-security bolt seal until it snaps shut, and takes a smartphone geotagged verification photo showing the seal and rear plate.',
  },
  {
    id: 'leak-test-sop',
    outputPath: 'public/videos/leak-test-sop.mp4',
    posterPath: 'public/images/hero-container.jpg',
    prompt:
      'Camera inside a spotless empty closed-body freight container with dry wooden flooring. Heavy rear steel doors swing shut into complete darkness showing zero roof pinholes and 100% weatherproof sealing, then open to bright industrial dock daylight.',
  },
  {
    id: 'driver-dock-guide',
    outputPath: 'public/videos/driver-dock-guide.mp4',
    posterPath: 'public/images/bolt-seal-dock.jpg',
    prompt:
      'Clear 4-shot warehouse dock instructional sequence: empty container with front plate, 50% stacked cartons, 100% loaded container before door close, and close-up of locked steel bolt seal plus stamped yellow POD receipt.',
  },
];

function loadEnvLocal() {
  const envFile = path.join(process.cwd(), '.env.local');
  if (!fs.existsSync(envFile)) return;
  const lines = fs.readFileSync(envFile, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
}

function printUsage() {
  console.log(`NCR FreightOS — Google Flow / Gemini Omni 1.2 Flash Asset CLI

Usage:
  node scripts/generate-flow-assets.mjs [options]

Options:
  --asset=<id|all>     Target asset ID (${ASSETS.map((a) => a.id).join(', ')}, or all) [default: all]
  --force              Overwrite existing MP4 files in public/videos/
  --text-only          Generate from text prompt only without reference still image
  --upload-supabase    Upload generated MP4s to Supabase public bucket "public-media"
  --list               List configured asset IDs and output paths
  --help               Show this help message

Environment:
  GEMINI_API_KEY               Required for generation (reads .env.local automatically)
  NEXT_PUBLIC_SUPABASE_URL     Required only with --upload-supabase
  SUPABASE_SERVICE_ROLE_KEY    Required only with --upload-supabase
`);
}

function extractVideoBase64(interaction) {
  if (interaction?.output_video?.data) {
    return interaction.output_video.data;
  }
  const steps = Array.isArray(interaction?.steps) ? interaction.steps : [];
  for (const step of steps) {
    const contents = Array.isArray(step?.content) ? step.content : [];
    for (const item of contents) {
      if (item?.type === 'video' && typeof item?.data === 'string' && item.data.length > 0) {
        return item.data;
      }
    }
  }
  return null;
}

async function uploadToSupabase(objectPath, buffer) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY for --upload-supabase'
    );
  }
  const { createClient } = await import('@supabase/supabase-js');
  const sb = createClient(url, key, { auth: { persistSession: false } });
  const { error } = await sb.storage.from('public-media').upload(objectPath, buffer, {
    contentType: 'video/mp4',
    upsert: true,
  });
  if (error) {
    throw new Error(`Supabase upload failed (${objectPath}): ${error.message}`);
  }
}

async function main() {
  loadEnvLocal();
  const args = process.argv.slice(2);

  if (args.includes('--help') || args.includes('-h')) {
    printUsage();
    return;
  }

  if (args.includes('--list')) {
    for (const a of ASSETS) {
      console.log(`- ${a.id} -> ${a.outputPath} (poster: ${a.posterPath})`);
    }
    return;
  }

  const assetArg = args.find((a) => a.startsWith('--asset='))?.split('=')[1] || 'all';
  const force = args.includes('--force');
  const textOnly = args.includes('--text-only');
  const shouldUpload = args.includes('--upload-supabase');

  const targets =
    assetArg === 'all' ? ASSETS : ASSETS.filter((a) => a.id === assetArg);
  if (targets.length === 0) {
    console.error(`Unknown asset ID "${assetArg}". Valid IDs: ${ASSETS.map((a) => a.id).join(', ')}`);
    process.exit(1);
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error(
      'GEMINI_API_KEY is not set. Add it to .env.local or export it before running generation.'
    );
    process.exit(1);
  }

  const ai = new GoogleGenAI({ apiKey, apiVersion: 'v1beta' });

  for (const asset of targets) {
    const absOut = path.join(process.cwd(), asset.outputPath);
    if (fs.existsSync(absOut) && !force) {
      console.log(`Skipping ${asset.id}: ${asset.outputPath} already exists (use --force to overwrite).`);
      continue;
    }

    const posterAbs = path.join(process.cwd(), asset.posterPath);
    const input =
      !textOnly && fs.existsSync(posterAbs)
        ? [
            {
              type: 'image',
              data: fs.readFileSync(posterAbs).toString('base64'),
              mime_type: 'image/jpeg',
            },
            {
              type: 'text',
              text: `${asset.prompt} Use the provided reference photograph for visual continuity of truck/container appearance and lighting.`,
            },
          ]
        : asset.prompt;

    console.log(`Generating ${asset.id} via gemini-omni-1.2-flash (v1beta)...`);
    const interaction = await ai.interactions.create({
      model: 'gemini-omni-1.2-flash',
      input,
    });

    const b64 = extractVideoBase64(interaction);
    if (!b64) {
      throw new Error(`Model did not return video bytes for asset "${asset.id}".`);
    }

    const buffer = Buffer.from(b64, 'base64');
    fs.mkdirSync(path.dirname(absOut), { recursive: true });
    fs.writeFileSync(absOut, buffer);
    console.log(`✓ Saved ${asset.outputPath} (${Math.round(buffer.length / 1024)} KB)`);

    if (shouldUpload) {
      const storagePath = asset.outputPath.replace(/^public\//, '');
      await uploadToSupabase(storagePath, buffer);
      console.log(`✓ Uploaded to Supabase public-media/${storagePath}`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
