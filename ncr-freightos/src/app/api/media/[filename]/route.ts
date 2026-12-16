import fs from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { FLOW_MEDIA_ASSETS } from '@/lib/constants/mediaAssets';

const PUBLIC_VIDEOS_DIR = path.join(process.cwd(), 'public', 'videos');
const ALLOWED_FILENAMES = new Set(
  Object.values(FLOW_MEDIA_ASSETS).map((a) => a.filename)
);

function readSlice(filePath: string, start: number, end: number): Uint8Array {
  const length = end - start + 1;
  const buffer = Buffer.alloc(length);
  const fd = fs.openSync(filePath, 'r');
  try {
    fs.readSync(fd, buffer, 0, length, start);
  } finally {
    fs.closeSync(fd);
  }
  return new Uint8Array(buffer);
}

export async function GET(
  req: Request,
  context: { params: Promise<{ filename: string }> }
) {
  const { filename } = await context.params;
  if (!ALLOWED_FILENAMES.has(filename)) {
    return NextResponse.json({ error: 'Unknown media asset' }, { status: 404 });
  }

  const filePath = path.join(PUBLIC_VIDEOS_DIR, filename);
  if (!fs.existsSync(filePath)) {
    return NextResponse.json({ error: 'Video not uploaded yet' }, { status: 404 });
  }

  const stat = fs.statSync(filePath);
  const total = stat.size;
  if (total === 0) {
    return NextResponse.json({ error: 'Empty video file' }, { status: 404 });
  }

  const rangeHeader = req.headers.get('range');
  if (rangeHeader && rangeHeader.startsWith('bytes=')) {
    const [startStr, endStr] = rangeHeader.slice('bytes='.length).split('-');
    const start = startStr ? Number.parseInt(startStr, 10) : 0;
    const rawEnd = endStr ? Number.parseInt(endStr, 10) : total - 1;

    if (
      Number.isNaN(start) ||
      Number.isNaN(rawEnd) ||
      start < 0 ||
      start >= total
    ) {
      return new NextResponse(null, {
        status: 416,
        headers: { 'Content-Range': `bytes */${total}` },
      });
    }

    const end = Math.min(rawEnd, total - 1);
    const chunk = readSlice(filePath, start, end);
    return new NextResponse(chunk as BodyInit, {
      status: 206,
      headers: {
        'Content-Type': 'video/mp4',
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(chunk.byteLength),
        'Cache-Control': 'public, max-age=60',
      },
    });
  }

  const full = readSlice(filePath, 0, total - 1);
  return new NextResponse(full as BodyInit, {
    status: 200,
    headers: {
      'Content-Type': 'video/mp4',
      'Accept-Ranges': 'bytes',
      'Content-Length': String(total),
      'Cache-Control': 'public, max-age=60',
    },
  });
}
