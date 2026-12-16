import fs from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { getServerSession } from '@/lib/auth/session';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { recordOperationalAudit } from '@/lib/audit/operations';
import { FLOW_MEDIA_ASSETS } from '@/lib/constants/mediaAssets';
import {
  getMediaSlotStatuses,
  isFlowAssetId,
  isValidMp4Buffer,
  saveMediaAsset,
} from '@/lib/media/studioStorage';

function extractVideoBase64(interaction: unknown): string | null {
  const obj = interaction as {
    output_video?: { data?: string };
    steps?: Array<{ content?: Array<{ type?: string; data?: string }> }>;
  } | null;

  if (obj?.output_video?.data) {
    return obj.output_video.data;
  }
  const steps = Array.isArray(obj?.steps) ? obj.steps : [];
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

export async function POST(req: Request) {
  try {
    const session = await getServerSession();
    if (!session) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }
    if (session.role !== 'admin') {
      return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
    }

    const limited = await enforceApiRateLimit(
      req,
      'admin-media-generate',
      session.uid,
      6,
      900
    );
    if (limited) return limited;

    const body = (await req.json().catch(() => ({}))) as { assetId?: string };
    const assetId = String(body.assetId || '');
    if (!isFlowAssetId(assetId)) {
      return NextResponse.json({ error: 'Invalid assetId.' }, { status: 400 });
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            'GEMINI_API_KEY is not configured. Export clips from flow.google and upload via Media Studio instead.',
        },
        { status: 501 }
      );
    }

    const asset = FLOW_MEDIA_ASSETS[assetId];
    const ai = new GoogleGenAI({ apiKey, apiVersion: 'v1beta' });
    const posterAbs = path.join(
      process.cwd(),
      'public',
      asset.poster.replace(/^\/+/, '')
    );
    const input = fs.existsSync(posterAbs)
      ? [
          {
            type: 'image' as const,
            data: fs.readFileSync(posterAbs).toString('base64'),
            mime_type: 'image/jpeg' as const,
          },
          {
            type: 'text' as const,
            text: `${asset.cliPrompt} Use the provided reference photograph for visual continuity of truck/container appearance and lighting.`,
          },
        ]
      : asset.cliPrompt;

    const interaction = await ai.interactions.create({
      model: 'gemini-omni-1.2-flash',
      input,
    });

    const b64 = extractVideoBase64(interaction);
    if (!b64) {
      return NextResponse.json(
        { error: 'Gemini Omni did not return video bytes for this prompt.' },
        { status: 502 }
      );
    }

    const buffer = Buffer.from(b64, 'base64');
    if (!isValidMp4Buffer(buffer)) {
      return NextResponse.json(
        { error: 'Generated response was not a valid MP4 container.' },
        { status: 502 }
      );
    }

    const saved = await saveMediaAsset(assetId, buffer);
    const slots = await getMediaSlotStatuses();
    const slot = slots.find((s) => s.asset.id === assetId) || null;

    await recordOperationalAudit(req, session, {
      action: 'MEDIA_GENERATE',
      entityType: 'media_asset',
      entityId: assetId,
      details: {
        model: 'gemini-omni-1.2-flash',
        sizeBytes: buffer.length,
        localSaved: saved.localSaved,
        remoteSaved: saved.remoteSaved,
      },
    });

    return NextResponse.json({ saved, slot });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Generation failed' },
      { status: 500 }
    );
  }
}
