# Google Flow Storyboard & Prompt Pack — NCR FreightOS

Use this guide in **Google Flow** (`https://flow.google`) or with the Track B CLI (`npm run media:generate`) to produce brand-consistent, compressed MP4 clips for **NCR FreightOS**.

---

## Asset Matrix

| Asset ID | Output Filename | Placement | Aspect | Duration | Reference Frame (Flow Ingredient) |
| --- | --- | --- | --- | --- | --- |
| `hero-dispatch` | `public/videos/hero-dispatch-loop.mp4` | Homepage (`/`) Hero Loop | `16:9` | 6–8s (loop, muted) | `public/images/hero-container.jpg` |
| `bolt-seal-sop` | `public/videos/bolt-seal-sop.mp4` | Homepage & `/compliance` | `16:9` | 8–10s | `public/images/bolt-seal-dock.jpg` |
| `leak-test-sop` | `public/videos/leak-test-sop.mp4` | `/compliance` & `/services` | `16:9` | 8s | `public/images/hero-container.jpg` |
| `driver-dock-guide` | `public/videos/driver-dock-guide.mp4` | `/driver/trip/[tripId]` (Photos tab) | `16:9` | 12–15s | `public/images/bolt-seal-dock.jpg` |

---

## Google Flow (`flow.google`) Prompts

### 1. `hero-dispatch-loop.mp4` — Hero Ambient Dock Loop
- **Mode:** Frames-to-Video (Start frame: `public/images/hero-container.jpg`)
- **Aspect Ratio:** `16:9`
- **Prompt:**
  > Smooth, steady architectural dolly shot at an industrial manufacturing factory dock in Delhi NCR at crisp morning golden hour. A clean white 20ft closed-body container truck slowly reverses into the loading bay with amber hazard lights pulsing softly. Clean concrete apron, sharp steel dock levelers, crisp industrial realism, 35mm documentary lens, zero text overlays, zero watermarks.
- **Negative Prompt:** `blurry, distorted text, deformed wheels, cartoon, rain storm, open tarpaulin truck, chaotic traffic`

### 2. `bolt-seal-sop.mp4` — Numbered Bolt Seal & 3-Stage Photo Lock
- **Mode:** Ingredients-to-Video / Frames-to-Video (Ingredient: `public/images/bolt-seal-dock.jpg`)
- **Aspect Ratio:** `16:9`
- **Prompt:**
  > Crisp documentary close-up at a modern Indian factory loading bay. A uniformed gate supervisor firmly closes heavy steel container doors, inserts a yellow-and-steel numbered high-security bolt seal through the locking hasp until it clicks shut, then steps back while capturing a sharp smartphone verification photo showing the seal and rear truck plate. Natural daylight, sharp metallic detail, no overlaid graphics.
- **Negative Prompt:** `wire tie, plastic zip tie, broken padlock, blurry hands, illegible distortion`

### 3. `leak-test-sop.mp4` — 30-Second Pin-Hole Daylight Leak Test
- **Mode:** Text-to-Video / Scene Builder
- **Aspect Ratio:** `16:9`
- **Prompt:**
  > Camera inside an empty, spotless closed-body steel freight container with clean dry wooden flooring. The heavy rear steel doors swing shut into complete darkness for two seconds to demonstrate zero roof pinholes and 100% waterproof sealing, then swing smoothly open again revealing bright industrial factory dock daylight. Crisp realistic lighting, high-trust industrial inspection feel.
- **Negative Prompt:** `rusty holes, wet floor, sunlight leaks through roof, garbage, open-top truck`

### 4. `driver-dock-guide.mp4` — Driver 5-Photo & Bolt Seal Upload Guide
- **Mode:** Scene Builder (multi-shot sequence)
- **Aspect Ratio:** `16:9` (or export `9:16` secondary cut for WhatsApp dispatch sharing)
- **Prompt:**
  > Clean 4-beat instructional sequence at an industrial warehouse dock: Shot 1 shows an empty container with its front number plate clearly visible; Shot 2 shows neatly stacked corrugated cartons filling half the container; Shot 3 shows full 100% load before doors close; Shot 4 shows a close-up of a locked steel bolt seal and a hand holding a stamped yellow Lorry Receipt POD copy. Bright, clear, easy-to-follow visual training style, no baked-in text.
- **Negative Prompt:** `shaky camera, dark night lighting, unreadable clutter, baked subtitles`

---

## Web Compression Checklist (FFmpeg)

After exporting raw clips from Google Flow (or generating via `npm run media:generate`), optimize file size for fast mobile and desktop delivery:

```bash
# Ambient hero loop (strip audio track, cap at 720p, <= 3 MB)
ffmpeg -i raw-hero.mp4 -an -vf "scale='min(1280,iw)':-2" -c:v libx264 -crf 28 -preset slow -movflags +faststart public/videos/hero-dispatch-loop.mp4

# Explainer / SOP clips (keep clean audio if present, faststart for streaming)
ffmpeg -i raw-sop.mp4 -vf "scale='min(1280,iw)':-2" -c:v libx264 -crf 26 -preset slow -c:a aac -b:a 96k -movflags +faststart public/videos/bolt-seal-sop.mp4
```

## Optional Supabase Public Bucket Hosting

If you set `NEXT_PUBLIC_MEDIA_BASE_URL` in `.env.local` (for example, `https://<project-ref>.supabase.co/storage/v1/object/public/public-media`), upload the `videos/` folder to that **public** bucket (or pass `--upload-supabase` to `scripts/generate-flow-assets.mjs`). If the CDN fails or is unset, `FlowVideoPlayer` automatically falls back to local `public/videos/*.mp4` and then to the `poster` image.
