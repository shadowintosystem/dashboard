import React, { useEffect, useRef, useState } from 'react';
import { Download, Film, Pause, Play, Sparkles } from 'lucide-react';
import { GIFEncoder, quantize, applyPalette } from 'gifenc';
import { GRAB_ASSETS } from '../lib/assets';
import { bi } from '../i18n/translations';
import type { Language } from '../types/grab';

export type WelcomeAnimationStyle = 'crimson_pulse' | 'obsidian_scan' | 'raven_embers';

interface WelcomeCardCanvasProps {
  language?: Language;
  username: string;
  headline: string;
  memberNumber: number;
  joinDate: string;
  avatarUrl?: string;
  inviterName?: string;
  animationStyle?: WelcomeAnimationStyle;
  onGifExported?: (info: { bytes: number; frames: number }) => void;
}

interface EmberSeed {
  xFrac: number;
  yOffset: number;
  speed: number;
  radius: number;
  phase: number;
  bright: boolean;
}

const EMBER_SEEDS: EmberSeed[] = Array.from({ length: 28 }, (_, i) => ({
  xFrac: ((i * 37 + 13) % 100) / 100,
  yOffset: ((i * 53 + 7) % 100) / 100,
  speed: 0.55 + (i % 5) * 0.16,
  radius: 1.4 + (i % 4) * 0.85,
  phase: i * 0.8,
  bright: i % 3 === 0,
}));

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function renderWelcomeFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number, // 0..1 seamless loop
  opts: {
    username: string;
    headline: string;
    memberNumber: number;
    joinDate: string;
    inviterName?: string;
    animationStyle: WelcomeAnimationStyle;
    bgImg: HTMLImageElement | null;
    logoImg: HTMLImageElement | null;
    avatarImg: HTMLImageElement | null;
  }
) {
  const s = width / 960; // scale factor relative to 960x400 master layout
  const theta = progress * Math.PI * 2;
  const pulse = 0.5 + 0.5 * Math.sin(theta);

  // 1. Base obsidian background
  ctx.fillStyle = '#070708';
  ctx.fillRect(0, 0, width, height);

  if (opts.bgImg && opts.bgImg.complete && opts.bgImg.naturalWidth > 0) {
    // Subtle slow breathing zoom
    const zoom = 1.02 + 0.025 * Math.sin(theta);
    const scale = Math.max(width / opts.bgImg.naturalWidth, height / opts.bgImg.naturalHeight) * zoom;
    const w = opts.bgImg.naturalWidth * scale;
    const h = opts.bgImg.naturalHeight * scale;
    ctx.drawImage(opts.bgImg, (width - w) / 2, (height - h) / 2, w, h);
  }

  // Dark moody vignette
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, 'rgba(7, 7, 8, 0.90)');
  grad.addColorStop(0.55, 'rgba(13, 13, 16, 0.76)');
  grad.addColorStop(1, 'rgba(7, 7, 8, 0.94)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Style-specific animated atmosphere
  if (opts.animationStyle === 'obsidian_scan') {
    // Subtle tactical grid
    ctx.strokeStyle = 'rgba(239, 239, 242, 0.04)';
    ctx.lineWidth = 1;
    const step = 36 * s;
    for (let gx = step; gx < width; gx += step) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, height);
      ctx.stroke();
    }
    for (let gy = step; gy < height; gy += step) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(width, gy);
      ctx.stroke();
    }

    // Horizontal scan beam sweeping smoothly
    const scanY = ((progress * 1.35) % 1) * height;
    const scanGrad = ctx.createLinearGradient(0, scanY - 38 * s, 0, scanY + 6 * s);
    scanGrad.addColorStop(0, 'rgba(220, 38, 38, 0)');
    scanGrad.addColorStop(0.85, 'rgba(220, 38, 38, 0.16)');
    scanGrad.addColorStop(1, 'rgba(239, 68, 68, 0.45)');
    ctx.fillStyle = scanGrad;
    ctx.fillRect(18 * s, scanY - 38 * s, width - 36 * s, 44 * s);
  } else {
    // Crimson radial aura behind avatar
    const auraRadius = (165 + pulse * 26) * s;
    const aura = ctx.createRadialGradient(155 * s, 200 * s, 10 * s, 155 * s, 200 * s, auraRadius);
    aura.addColorStop(0, `rgba(220, 38, 38, ${0.24 + pulse * 0.14})`);
    aura.addColorStop(0.55, 'rgba(185, 28, 28, 0.08)');
    aura.addColorStop(1, 'rgba(7, 7, 8, 0)');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, width, height);

    // Diagonal light shimmer sweep
    const sweepX = -width * 0.3 + progress * width * 1.65;
    const sweepGrad = ctx.createLinearGradient(sweepX - 90 * s, 0, sweepX + 90 * s, height);
    sweepGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    sweepGrad.addColorStop(0.5, 'rgba(220, 38, 38, 0.09)');
    sweepGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sweepGrad;
    ctx.fillRect(18 * s, 18 * s, width - 36 * s, height - 36 * s);
  }

  // Rising ember particles (denser for raven_embers)
  const emberCount = opts.animationStyle === 'raven_embers' ? EMBER_SEEDS.length : 14;
  for (let i = 0; i < emberCount; i++) {
    const e = EMBER_SEEDS[i];
    const yProg = (e.yOffset + progress * e.speed) % 1;
    const ey = height - yProg * (height + 24 * s);
    const ex = e.xFrac * width + Math.sin(theta + e.phase) * 14 * s;
    const alpha = Math.sin(yProg * Math.PI) * (e.bright ? 0.85 : 0.45);
    ctx.beginPath();
    ctx.arc(ex, ey, e.radius * s, 0, Math.PI * 2);
    ctx.fillStyle = e.bright
      ? `rgba(248, 113, 113, ${alpha.toFixed(3)})`
      : `rgba(185, 28, 28, ${alpha.toFixed(3)})`;
    ctx.fill();
  }

  // 2. Crisp architectural border + animated top crimson beam
  ctx.strokeStyle = 'rgba(239, 239, 242, 0.14)';
  ctx.lineWidth = Math.max(1.5, 2 * s);
  ctx.strokeRect(18 * s, 18 * s, width - 36 * s, height - 36 * s);

  // Base crimson bar + glowing animated pulse runner along top bar
  ctx.fillStyle = '#7F1D1D';
  ctx.fillRect(18 * s, 18 * s, width - 36 * s, 4 * s);
  const runnerW = (width - 36 * s) * 0.34;
  const runnerX = 18 * s + ((progress * (width - 36 * s + runnerW)) % (width - 36 * s + runnerW)) - runnerW;
  ctx.save();
  ctx.beginPath();
  ctx.rect(18 * s, 18 * s, width - 36 * s, 4 * s);
  ctx.clip();
  const barGrad = ctx.createLinearGradient(runnerX, 0, runnerX + runnerW, 0);
  barGrad.addColorStop(0, '#7F1D1D');
  barGrad.addColorStop(0.5, '#EF4444');
  barGrad.addColorStop(1, '#7F1D1D');
  ctx.fillStyle = barGrad;
  ctx.fillRect(runnerX, 18 * s, runnerW, 4 * s);
  ctx.restore();

  // 3. Personalized Member Avatar + Animated Rotating Crimson Rings
  const cx = 155 * s;
  const cy = 200 * s;
  const radius = 78 * s;

  // Outer rotating dashed tactical ring
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(theta);
  ctx.beginPath();
  ctx.arc(0, 0, radius + 14 * s, 0, Math.PI * 2);
  ctx.strokeStyle = `rgba(220, 38, 38, ${(0.55 + 0.35 * pulse).toFixed(3)})`;
  ctx.lineWidth = 2.5 * s;
  ctx.setLineDash([18 * s, 10 * s, 6 * s, 10 * s]);
  ctx.stroke();
  ctx.restore();

  // Counter-rotating inner arc accents
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-theta * 1.5);
  ctx.beginPath();
  ctx.arc(0, 0, radius + 7 * s, 0, Math.PI * 0.65);
  ctx.strokeStyle = '#EFEFF2';
  ctx.lineWidth = 2 * s;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, radius + 7 * s, Math.PI, Math.PI * 1.65);
  ctx.strokeStyle = '#DC2626';
  ctx.lineWidth = 2 * s;
  ctx.stroke();
  ctx.restore();

  // Avatar circular clip + real photo or monogram fallback
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = '#141418';
  ctx.fill();
  ctx.clip();

  if (opts.avatarImg && opts.avatarImg.complete && opts.avatarImg.naturalWidth > 0) {
    const imgScale = Math.max(
      (radius * 2) / opts.avatarImg.naturalWidth,
      (radius * 2) / opts.avatarImg.naturalHeight
    );
    const iw = opts.avatarImg.naturalWidth * imgScale;
    const ih = opts.avatarImg.naturalHeight * imgScale;
    ctx.drawImage(opts.avatarImg, cx - iw / 2, cy - ih / 2, iw, ih);
  } else {
    const initials =
      opts.username
        .split(/[\s._-]+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() || '')
        .join('') || 'GR';
    const avGrad = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
    avGrad.addColorStop(0, '#1C1C22');
    avGrad.addColorStop(1, '#0D0D10');
    ctx.fillStyle = avGrad;
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${Math.round(42 * s)}px "Chakra Petch", "Alexandria", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials, cx, cy + 2 * s);
  }
  ctx.restore();

  // Avatar crisp rim
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.lineWidth = 3.5 * s;
  ctx.strokeStyle = '#B91C1C';
  ctx.stroke();

  // 4. Animated Crimson Diamond + Headline
  ctx.save();
  ctx.translate(282 * s, 114 * s);
  ctx.rotate(Math.PI / 4 + Math.sin(theta) * 0.25);
  const dScale = 1 + 0.14 * pulse;
  ctx.scale(dScale, dScale);
  ctx.fillStyle = '#DC2626';
  ctx.fillRect(-6 * s, -6 * s, 12 * s, 12 * s);
  ctx.restore();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 ${Math.round(19 * s)}px "Chakra Petch", "Alexandria", sans-serif`;
  ctx.fillText(opts.headline.slice(0, 40), 306 * s, 121 * s);

  // 5. Animated Member Name (clean solid white)
  const nameFloat = Math.sin(theta) * 2.5 * s;
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 8 * s;
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 ${Math.round(44 * s)}px "Chakra Petch", "Alexandria", sans-serif`;
  ctx.fillText(opts.username.slice(0, 24), 274 * s, 190 * s + nameFloat);
  ctx.restore();

  // Animated underline bar under member name
  const underlineW = (180 + 130 * pulse) * s;
  const ulGrad = ctx.createLinearGradient(274 * s, 0, 274 * s + underlineW, 0);
  ulGrad.addColorStop(0, '#DC2626');
  ulGrad.addColorStop(1, 'rgba(220, 38, 38, 0)');
  ctx.fillStyle = ulGrad;
  ctx.fillRect(274 * s, 206 * s, underlineW, 2.5 * s);

  // 6. Animated Member Number Badge (smooth counter roll-in on first half of loop, settles on exact #memberNumber)
  const rollFactor = progress < 0.35 ? progress / 0.35 : 1;
  const eased = 1 - Math.pow(1 - rollFactor, 3);
  const startNum = Math.max(1, opts.memberNumber - 12);
  const displayedNum = Math.round(startNum + (opts.memberNumber - startNum) * eased);

  // Member number box
  const badgeX = 274 * s;
  const badgeY = 224 * s;
  const badgeW = 196 * s;
  const badgeH = 38 * s;
  drawRoundedRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 6 * s);
  ctx.fillStyle = 'rgba(185, 28, 28, 0.22)';
  ctx.fill();
  ctx.strokeStyle = `rgba(220, 38, 38, ${(0.55 + 0.35 * pulse).toFixed(3)})`;
  ctx.lineWidth = 1.5 * s;
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 ${Math.round(18 * s)}px "Chakra Petch", "Alexandria", sans-serif`;
  ctx.fillText(`MEMBER #${displayedNum}`, badgeX + 14 * s, badgeY + 25 * s);

  // Join date & inviter line
  ctx.fillStyle = '#E4E4E7';
  ctx.font = `600 ${Math.round(15 * s)}px "Chakra Petch", "Alexandria", sans-serif`;
  ctx.fillText(`JOINED ${opts.joinDate}`, badgeX + badgeW + 18 * s, badgeY + 24 * s);

  if (opts.inviterName && opts.inviterName.trim()) {
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `600 ${Math.round(15 * s)}px "Chakra Petch", "Alexandria", sans-serif`;
    ctx.fillText(`INVITED BY ${opts.inviterName.trim().slice(0, 22)}`, 274 * s, 294 * s);
  }

  ctx.fillStyle = '#A1A1AA';
  ctx.font = `600 ${Math.round(13 * s)}px "Chakra Petch", "Alexandria", sans-serif`;
  ctx.fillText('THE GATE  ·  THE ACADEMY  ·  THE LAB', 274 * s, 328 * s);

  // 7. GRAB Emblem in bottom-right corner with breathing halo
  if (opts.logoImg && opts.logoImg.complete && opts.logoImg.naturalWidth > 0) {
    const logoSize = 86 * s;
    const lx = width - 122 * s;
    const ly = height - 122 * s;
    ctx.save();
    ctx.globalAlpha = 0.88 + 0.12 * pulse;
    ctx.drawImage(opts.logoImg, lx, ly, logoSize, logoSize);
    ctx.restore();
  }
}

export const WelcomeCardCanvas: React.FC<WelcomeCardCanvasProps> = ({
  language = 'ar',
  username,
  headline,
  memberNumber,
  joinDate,
  avatarUrl,
  inviterName,
  animationStyle = 'crimson_pulse',
  onGifExported,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const logoImgRef = useRef<HTMLImageElement | null>(null);
  const avatarImgRef = useRef<HTMLImageElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(true);
  const [encodingGif, setEncodingGif] = useState(false);
  const [generatedGifUrl, setGeneratedGifUrl] = useState<string | null>(null);
  const [gifMeta, setGifMeta] = useState<{ bytes: number; frames: number } | null>(null);

  // Load static background & logo once
  useEffect(() => {
    const bg = new Image();
    bg.crossOrigin = 'anonymous';
    bg.src = GRAB_ASSETS.welcomeBanner;
    bg.onload = () => {
      bgImgRef.current = bg;
    };

    const logo = new Image();
    logo.crossOrigin = 'anonymous';
    logo.src = GRAB_ASSETS.logo;
    logo.onload = () => {
      logoImgRef.current = logo;
    };
  }, []);

  // Load member avatar whenever avatarUrl changes
  useEffect(() => {
    if (!avatarUrl || !avatarUrl.trim()) {
      avatarImgRef.current = null;
      return;
    }
    const img = new Image();
    if (!avatarUrl.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      avatarImgRef.current = img;
    };
    img.onerror = () => {
      avatarImgRef.current = null;
    };
    img.src = avatarUrl.trim();
  }, [avatarUrl]);

  // Cleanup generated object URL on unmount or regenerate
  useEffect(() => {
    return () => {
      if (generatedGifUrl) URL.revokeObjectURL(generatedGifUrl);
    };
  }, [generatedGifUrl]);

  // Live 60fps Canvas Animation Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = 960;
    const height = 400;
    canvas.width = width;
    canvas.height = height;

    let rafId = 0;
    const startTs = performance.now();
    const cycleMs = 3200;

    const tick = (now: number) => {
      const progress = isPlaying ? ((now - startTs) % cycleMs) / cycleMs : 0.42;
      renderWelcomeFrame(ctx, width, height, progress, {
        username,
        headline,
        memberNumber,
        joinDate,
        inviterName,
        animationStyle,
        bgImg: bgImgRef.current,
        logoImg: logoImgRef.current,
        avatarImg: avatarImgRef.current,
      });
      if (isPlaying) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [username, headline, memberNumber, joinDate, inviterName, animationStyle, isPlaying, avatarUrl]);

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `grab-welcome-${username.toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]+/g, '-')}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const handleExportAnimatedGif = async () => {
    setEncodingGif(true);
    try {
      // Yield a frame so button loading state renders cleanly
      await new Promise((r) => setTimeout(r, 30));

      const gifW = 640;
      const gifH = 266;
      const totalFrames = 20;
      const delayMs = 75;

      const offscreen = document.createElement('canvas');
      offscreen.width = gifW;
      offscreen.height = gifH;
      const offCtx = offscreen.getContext('2d', { willReadFrequently: true });
      if (!offCtx) throw new Error('Canvas context unavailable');

      const encoder = GIFEncoder();

      for (let f = 0; f < totalFrames; f++) {
        const progress = f / totalFrames;
        renderWelcomeFrame(offCtx, gifW, gifH, progress, {
          username,
          headline,
          memberNumber,
          joinDate,
          inviterName,
          animationStyle,
          bgImg: bgImgRef.current,
          logoImg: logoImgRef.current,
          avatarImg: avatarImgRef.current,
        });

        const imgData = offCtx.getImageData(0, 0, gifW, gifH);
        const palette = quantize(imgData.data, 128);
        const indexed = applyPalette(imgData.data, palette);
        encoder.writeFrame(indexed, gifW, gifH, {
          palette,
          delay: delayMs,
          repeat: 0,
        });
      }

      encoder.finish();
      const bytes = encoder.bytes();
      const blob = new Blob([new Uint8Array(bytes)], { type: 'image/gif' });
      const url = URL.createObjectURL(blob);

      if (generatedGifUrl) URL.revokeObjectURL(generatedGifUrl);
      setGeneratedGifUrl(url);
      setGifMeta({ bytes: bytes.length, frames: totalFrames });
      onGifExported?.({ bytes: bytes.length, frames: totalFrames });

      // Trigger automatic download of the personalized GIF
      const safeName = username.toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]+/g, '-') || 'member';
      const link = document.createElement('a');
      link.download = `grab-welcome-${safeName}-#${memberNumber}.gif`;
      link.href = url;
      link.click();
    } finally {
      setEncodingGif(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="relative border border-white/[0.08] rounded-xl overflow-hidden bg-[#08080A]">
        <canvas
          ref={canvasRef}
          data-testid="welcome-card-canvas"
          className="w-full h-auto block"
          aria-label={bi(
            language,
            `معاينة بطاقة الترحيب المتحركة GIF للعضو ${username}`,
            `Animated welcome GIF preview for ${username}`
          )}
        />
        <div className="absolute top-3 end-3 flex items-center gap-1.5 bg-[#08080A]/85 backdrop-blur-xs border border-white/[0.1] rounded-md px-2.5 py-1 text-[11px] font-mono text-[#F4F4F6]">
          <span
            className={`w-1.5 h-1.5 rounded-full ${isPlaying ? 'bg-[#DC2626]' : 'bg-[#6B6B76]'}`}
          />
          <span dir="ltr">GIF · 60fps</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#8E8E98]">
        <span>
          {bi(
            language,
            'بطاقة ترحيب متحركة مخصصة بصورة العضو واسمه ورقم عضويته المتحرّك (GIF89a)',
            'Personalized animated welcome card with member avatar, name, and rolling member # (GIF89a)'
          )}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className="grab-btn-secondary grab-btn-sm"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isPlaying ? bi(language, 'إيقاف مؤقت', 'Pause') : bi(language, 'تشغيل', 'Play')}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPng}
            className="grab-btn-secondary grab-btn-sm"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{bi(language, 'تحميل PNG', 'PNG')}</span>
          </button>

          <button
            type="button"
            disabled={encodingGif}
            onClick={handleExportAnimatedGif}
            data-testid="export-welcome-gif-btn"
            className="grab-btn-primary grab-btn-sm"
          >
            <Film className="w-3.5 h-3.5" />
            <span>
              {encodingGif
                ? bi(language, 'جارٍ توليد GIF المتحرك...', 'Encoding Animated GIF...')
                : bi(language, 'تصدير GIF متحرك', 'Export Animated GIF')}
            </span>
          </button>
        </div>
      </div>

      {generatedGifUrl && gifMeta && (
        <div
          data-testid="generated-gif-preview"
          className="p-4 rounded-xl bg-[#0B0B0F] border border-[#DC2626]/35 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-medium text-[#F4F4F6]">
              <Sparkles className="w-4 h-4 text-[#DC2626]" />
              <span>
                {bi(
                  language,
                  'ملف GIF المتحرك المخصّص جاهز للإرسال في ديسكورد',
                  'Encoded Animated GIF Ready for Discord'
                )}
              </span>
            </div>
            <span className="font-mono text-[#8E8E98] tabular-nums" dir="ltr">
              {gifMeta.frames} frames · {(gifMeta.bytes / 1024).toFixed(0)} KB · image/gif
            </span>
          </div>
          <img
            src={generatedGifUrl}
            alt={bi(language, `ملف GIF الترحيبي للعضو ${username}`, `Animated welcome GIF for ${username}`)}
            className="w-full h-auto rounded-lg border border-white/[0.08] block"
          />
        </div>
      )}
    </div>
  );
};
