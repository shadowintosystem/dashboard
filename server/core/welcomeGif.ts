import fs from 'fs';
import path from 'path';
import gifenc from 'gifenc';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';

const { GIFEncoder, quantize, applyPalette } = gifenc;

let customFontsInitialized = false;
let customFontsAvailable = false;

function ensureCustomGifFonts(): boolean {
  if (customFontsInitialized) return customFontsAvailable;
  customFontsInitialized = true;
  try {
    const candidates = [
      path.resolve(process.cwd(), 'public', 'fonts'),
      path.resolve(process.cwd(), 'assets', 'fonts'),
      path.resolve(process.cwd(), '..', 'public', 'fonts'),
    ];
    for (const dir of candidates) {
      const chakraBold = path.join(dir, 'chakra-petch-bold.ttf');
      const chakraSemi = path.join(dir, 'chakra-petch-semibold.ttf');
      const alexBold = path.join(dir, 'alexandria-bold.ttf');
      const alexSemi = path.join(dir, 'alexandria-semibold.ttf');
      if (fs.existsSync(chakraBold) && fs.existsSync(alexBold)) {
        GlobalFonts.registerFromPath(chakraBold, 'Chakra Petch Bold');
        GlobalFonts.registerFromPath(fs.existsSync(chakraSemi) ? chakraSemi : chakraBold, 'Chakra Petch SemiBold');
        GlobalFonts.registerFromPath(alexBold, 'Alexandria Bold');
        GlobalFonts.registerFromPath(fs.existsSync(alexSemi) ? alexSemi : alexBold, 'Alexandria SemiBold');
        customFontsAvailable =
          GlobalFonts.has('Chakra Petch Bold') && GlobalFonts.has('Alexandria Bold');
        break;
      }
    }
  } catch {
    customFontsAvailable = false;
  }
  return customFontsAvailable;
}

function alphaCompositeCanvasIntoRgba(
  target: Uint8Array,
  src: Uint8ClampedArray,
  width: number,
  height: number
) {
  const len = width * height * 4;
  for (let i = 0; i < len; i += 4) {
    const sa = src[i + 3];
    if (sa === 0) continue;
    if (sa === 255) {
      target[i] = src[i];
      target[i + 1] = src[i + 1];
      target[i + 2] = src[i + 2];
      target[i + 3] = 255;
    } else {
      const a = sa / 255;
      const inv = 1 - a;
      target[i] = Math.round(target[i] * inv + src[i] * a);
      target[i + 1] = Math.round(target[i + 1] * inv + src[i + 1] * a);
      target[i + 2] = Math.round(target[i + 2] * inv + src[i + 2] * a);
      target[i + 3] = 255;
    }
  }
}

export type WelcomeAnimationStyle = 'crimson_pulse' | 'obsidian_scan' | 'raven_embers';

export interface DecodedAvatarBitmap {
  width: number;
  height: number;
  data: Uint8Array;
}

export interface WelcomeGifOptions {
  username: string;
  memberNumber: number;
  headline?: string;
  inviterName?: string | null;
  animationStyle?: WelcomeAnimationStyle;
  avatarBitmap?: DecodedAvatarBitmap | null;
}

export interface WelcomeGifRenderResult {
  buffer: Buffer;
  width: number;
  height: number;
  frameCount: number;
  avatarComposited: boolean;
}

const MAX_AVATAR_DIMENSION = 2048;

/**
 * Safely decodes PNG or JPEG binary image buffers into raw RGBA bitmaps in pure JS.
 * Enforces strict magic-byte validation and dimension bounds to avoid decompression bombs.
 */
export function decodeAvatarImageBuffer(raw: Buffer): DecodedAvatarBitmap | null {
  if (!raw || raw.length < 16) return null;

  // PNG magic bytes: 89 50 4E 47 0D 0A 1A 0A
  if (
    raw[0] === 0x89 &&
    raw[1] === 0x50 &&
    raw[2] === 0x4e &&
    raw[3] === 0x47 &&
    raw[4] === 0x0d &&
    raw[5] === 0x0a &&
    raw[6] === 0x1a &&
    raw[7] === 0x0a
  ) {
    try {
      const parsed = PNG.sync.read(raw);
      if (
        !parsed ||
        parsed.width <= 0 ||
        parsed.height <= 0 ||
        parsed.width > MAX_AVATAR_DIMENSION ||
        parsed.height > MAX_AVATAR_DIMENSION
      ) {
        return null;
      }
      return {
        width: parsed.width,
        height: parsed.height,
        data: new Uint8Array(parsed.data.buffer, parsed.data.byteOffset, parsed.data.byteLength),
      };
    } catch {
      return null;
    }
  }

  // JPEG magic bytes: FF D8 FF
  if (raw[0] === 0xff && raw[1] === 0xd8 && raw[2] === 0xff) {
    try {
      const decoded = jpeg.decode(raw, {
        useTArray: true,
        maxMemoryUsageInMB: 64,
        maxResolutionInMP: 8,
      });
      if (
        !decoded ||
        decoded.width <= 0 ||
        decoded.height <= 0 ||
        decoded.width > MAX_AVATAR_DIMENSION ||
        decoded.height > MAX_AVATAR_DIMENSION
      ) {
        return null;
      }
      return {
        width: decoded.width,
        height: decoded.height,
        data: decoded.data,
      };
    } catch {
      return null;
    }
  }

  return null;
}

// Crisp 5x7 uppercase/numeric/symbol pixel bitmap font for reliable server-side GIF text
const FONT_5X7: Record<string, string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11100', '10010', '10001', '10001', '10001', '10010', '11100'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  '#': ['01010', '11111', '01010', '01010', '11111', '01010', '00000'],
  '@': ['01110', '10001', '10111', '10101', '10110', '10000', '01110'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  '_': ['00000', '00000', '00000', '00000', '00000', '00000', '11111'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  ':': ['00000', '00100', '00100', '00000', '00100', '00100', '00000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

function setPixel(
  buf: Uint8Array,
  width: number,
  height: number,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
  alpha = 1
) {
  const ix = Math.round(x);
  const iy = Math.round(y);
  if (ix < 0 || ix >= width || iy < 0 || iy >= height) return;
  const idx = (iy * width + ix) * 4;
  if (alpha >= 1) {
    buf[idx] = r;
    buf[idx + 1] = g;
    buf[idx + 2] = b;
    buf[idx + 3] = 255;
  } else if (alpha > 0) {
    const inv = 1 - alpha;
    buf[idx] = Math.round(buf[idx] * inv + r * alpha);
    buf[idx + 1] = Math.round(buf[idx + 1] * inv + g * alpha);
    buf[idx + 2] = Math.round(buf[idx + 2] * inv + b * alpha);
    buf[idx + 3] = 255;
  }
}

function drawRect(
  buf: Uint8Array,
  w: number,
  h: number,
  x: number,
  y: number,
  rw: number,
  rh: number,
  r: number,
  g: number,
  b: number,
  alpha = 1
) {
  for (let dy = 0; dy < rh; dy++) {
    for (let dx = 0; dx < rw; dx++) {
      setPixel(buf, w, h, x + dx, y + dy, r, g, b, alpha);
    }
  }
}

function drawText(
  buf: Uint8Array,
  w: number,
  h: number,
  text: string,
  x: number,
  y: number,
  scale: number,
  r: number,
  g: number,
  b: number,
  alpha = 1
) {
  const clean = text.toUpperCase().replace(/[^A-Z0-9#@._!:/ -]/g, ' ');
  let cursorX = x;
  for (const ch of clean) {
    const glyph = FONT_5X7[ch] ?? FONT_5X7[' '];
    for (let gy = 0; gy < 7; gy++) {
      for (let gx = 0; gx < 5; gx++) {
        if (glyph[gy][gx] === '1') {
          drawRect(buf, w, h, cursorX + gx * scale, y + gy * scale, scale, scale, r, g, b, alpha);
        }
      }
    }
    cursorX += 6 * scale;
  }
}

const ARABIC_TO_LATIN: Record<string, string> = {
  'ا': 'A', 'أ': 'A', 'إ': 'I', 'آ': 'A', 'ب': 'B', 'ت': 'T', 'ث': 'TH',
  'ج': 'J', 'ح': 'H', 'خ': 'KH', 'د': 'D', 'ذ': 'DH', 'ر': 'R', 'ز': 'Z',
  'س': 'S', 'ش': 'SH', 'ص': 'S', 'ض': 'D', 'ط': 'T', 'ظ': 'Z', 'ع': 'A',
  'غ': 'GH', 'ف': 'F', 'ق': 'Q', 'ك': 'K', 'ل': 'L', 'م': 'M', 'ن': 'N',
  'ه': 'H', 'ة': 'A', 'و': 'W', 'ؤ': 'W', 'ي': 'Y', 'ى': 'A', 'ئ': 'Y',
  'ء': '',
};

export function toBitmapAscii(raw: string): string {
  let out = '';
  for (const ch of raw) {
    if (/[\x20-\x7E]/.test(ch)) {
      out += ch;
    } else if (ARABIC_TO_LATIN[ch] !== undefined) {
      out += ARABIC_TO_LATIN[ch];
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

/**
 * Samples a decoded RGBA bitmap using center-crop cover scaling and bilinear interpolation.
 */
function sampleCoverBilinear(
  src: DecodedAvatarBitmap,
  u: number, // 0..1
  v: number // 0..1
): [number, number, number, number] {
  const minSide = Math.min(src.width, src.height);
  const offsetX = (src.width - minSide) * 0.5;
  const offsetY = (src.height - minSide) * 0.5;

  const sx = Math.max(0, Math.min(src.width - 1, offsetX + u * (minSide - 1)));
  const sy = Math.max(0, Math.min(src.height - 1, offsetY + v * (minSide - 1)));

  const x0 = Math.floor(sx);
  const y0 = Math.floor(sy);
  const x1 = Math.min(src.width - 1, x0 + 1);
  const y1 = Math.min(src.height - 1, y0 + 1);

  const fx = sx - x0;
  const fy = sy - y0;

  const i00 = (y0 * src.width + x0) * 4;
  const i10 = (y0 * src.width + x1) * 4;
  const i01 = (y1 * src.width + x0) * 4;
  const i11 = (y1 * src.width + x1) * 4;

  const w00 = (1 - fx) * (1 - fy);
  const w10 = fx * (1 - fy);
  const w01 = (1 - fx) * fy;
  const w11 = fx * fy;

  const r = src.data[i00] * w00 + src.data[i10] * w10 + src.data[i01] * w01 + src.data[i11] * w11;
  const g = src.data[i00 + 1] * w00 + src.data[i10 + 1] * w10 + src.data[i01 + 1] * w01 + src.data[i11 + 1] * w11;
  const b = src.data[i00 + 2] * w00 + src.data[i10 + 2] * w10 + src.data[i01 + 2] * w01 + src.data[i11 + 2] * w11;
  const a = src.data[i00 + 3] * w00 + src.data[i10 + 3] * w10 + src.data[i01 + 3] * w01 + src.data[i11 + 3] * w11;

  return [Math.round(r), Math.round(g), Math.round(b), a / 255];
}

/**
 * Generates a high-craft multi-frame animated GIF binary Buffer in pure Node.js
 * featuring the member's real circular-masked avatar (when available), username,
 * animated join-count roll-up, and Ghrab obsidian/crimson motion effects.
 */
export function renderWelcomeGif(options: WelcomeGifOptions & { staticMode?: boolean }): WelcomeGifRenderResult {
  const width = 540;
  const height = 220;
  const isStatic = Boolean(options.staticMode);
  const totalFrames = isStatic ? 1 : 18;
  const delayMs = isStatic ? 0 : 75;
  const style = options.animationStyle ?? 'crimson_pulse';
  const cleanName = toBitmapAscii(options.username || '') || 'GHRAB MEMBER';
  const initials =
    cleanName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0])
      .join('')
      .toUpperCase() || 'GR';

  const safeMemberNum = Math.max(1, Math.min(9_999_999, Math.round(options.memberNumber || 1)));
  const memberStr = `MEMBER #${String(safeMemberNum).padStart(4, '0')}`;
  const headline = toBitmapAscii(options.headline || '') || 'WELCOME TO GHRAB';
  const cleanInviter = options.inviterName ? toBitmapAscii(options.inviterName) : '';
  const avatarBitmap = options.avatarBitmap ?? null;

  // Pre-resample real member avatar once into a crisp square RGBA sprite for fast per-frame compositing
  const avatarRadius = 46;
  const spriteSize = avatarRadius * 2 + 2;
  let avatarSprite: Uint8Array | null = null;
  if (avatarBitmap) {
    avatarSprite = new Uint8Array(spriteSize * spriteSize * 4);
    for (let sy = 0; sy < spriteSize; sy++) {
      for (let sx = 0; sx < spriteSize; sx++) {
        const [r, g, b, a] = sampleCoverBilinear(
          avatarBitmap,
          sx / (spriteSize - 1),
          sy / (spriteSize - 1)
        );
        const idx = (sy * spriteSize + sx) * 4;
        avatarSprite[idx] = r;
        avatarSprite[idx + 1] = g;
        avatarSprite[idx + 2] = b;
        avatarSprite[idx + 3] = Math.round(a * 255);
      }
    }
  }

  const cx = 92;
  const cy = 110;
  const gif = GIFEncoder();

  for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
    const frame = isStatic ? 9 : frameIdx;
    const t = isStatic ? 0.5 : frameIdx / totalFrames; // 0 .. <1
    const phase = t * Math.PI * 2;
    const pulse = 0.5 + 0.5 * Math.sin(phase);
    const rgba = new Uint8Array(width * height * 4);

    const scanX = Math.floor(t * (width + 160)) - 80;
    const scanY = Math.floor(t * height);

    // 1. Obsidian backdrop with motion-style lighting
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let r = 7 + Math.floor((y / height) * 8);
        let g = 7 + Math.floor((y / height) * 8);
        let b = 10 + Math.floor((y / height) * 10);

        // Subtle architectural grid dots
        if (x % 24 === 0 && y % 24 === 0) {
          r += 10;
          g += 10;
          b += 14;
        }

        // Radial crimson aura centered behind avatar
        const dx = x - cx;
        const dy = y - cy;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 92) {
          const glowStrength = style === 'crimson_pulse' ? 0.34 + 0.18 * pulse : 0.24 + 0.12 * pulse;
          const glow = Math.max(0, 1 - dist / 92) * glowStrength;
          r = Math.min(255, Math.round(r + 195 * glow));
          g = Math.min(255, Math.round(g + 26 * glow));
          b = Math.min(255, Math.round(b + 30 * glow));
        }

        // Diagonal crimson sheen
        if (style === 'crimson_pulse' || style === 'obsidian_scan') {
          const diag = Math.abs(x - (scanX + y * 0.42));
          if (diag < 30) {
            const sweep = (1 - diag / 30) * (style === 'obsidian_scan' ? 0.26 : 0.18);
            r = Math.min(255, Math.round(r + 220 * sweep));
            g = Math.min(255, Math.round(g + 38 * sweep));
            b = Math.min(255, Math.round(b + 38 * sweep));
          }
        }

        // Horizontal HUD scanline for obsidian_scan
        if (style === 'obsidian_scan') {
          const dyScan = Math.abs(y - scanY);
          if (dyScan < 3) {
            const beam = (1 - dyScan / 3) * 0.32;
            r = Math.min(255, Math.round(r + 220 * beam));
            g = Math.min(255, Math.round(g + 56 * beam));
            b = Math.min(255, Math.round(b + 56 * beam));
          }
        }

        const idx = (y * width + x) * 4;
        rgba[idx] = r;
        rgba[idx + 1] = g;
        rgba[idx + 2] = b;
        rgba[idx + 3] = 255;
      }
    }

    // 2. Architectural frame border + animated crimson tracer along top bar
    drawRect(rgba, width, height, 10, 10, width - 20, 1, 46, 46, 56);
    drawRect(rgba, width, height, 10, height - 11, width - 20, 1, 46, 46, 56);
    drawRect(rgba, width, height, 10, 10, 1, height - 20, 46, 46, 56);
    drawRect(rgba, width, height, width - 11, 10, 1, height - 20, 46, 46, 56);
    // Corner ticks
    drawRect(rgba, width, height, 10, height - 15, 16, 2, 185, 28, 28);
    drawRect(rgba, width, height, width - 26, height - 15, 16, 2, 185, 28, 28);
    // Top crimson accent bar + moving tracer
    drawRect(rgba, width, height, 10, 10, width - 20, 3, 185, 28, 28);
    const tracerX = 10 + Math.floor(t * (width - 96));
    drawRect(rgba, width, height, tracerX, 10, 76, 3, 252, 165, 165);

    // 3. Floating ember particles (denser & warmer on raven_embers)
    const emberCount = style === 'raven_embers' ? 28 : 14;
    for (let p = 0; p < emberCount; p++) {
      const speedY = style === 'raven_embers' ? 8 + (p % 4) * 3 : 6;
      const px = ((p * 83 + frame * (p % 2 === 0 ? 7 : 11)) % (width - 36)) + 18;
      const py = height - 18 - ((p * 41 + frame * speedY) % (height - 42));
      const size = p % 4 === 0 ? 3 : 2;
      const warmG = style === 'raven_embers' && p % 3 === 0 ? 110 : 42;
      drawRect(rgba, width, height, px, py, size, size, 232, warmG, 42, 0.72);
    }

    // 4. Personalized Circular Member Avatar + Animated Rotating Crimson Arc
    const entranceScale = frame < 4 ? 0.86 + (frame / 4) * 0.14 : 1;
    const effRadius = avatarRadius * entranceScale;
    const outerLimit = Math.ceil(avatarRadius + 10);

    for (let y = cy - outerLimit; y <= cy + outerLimit; y++) {
      for (let x = cx - outerLimit; x <= cx + outerLimit; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const d = Math.sqrt(dx * dx + dy * dy);

        if (d <= effRadius - 1.5) {
          if (avatarSprite) {
            const u = (dx / effRadius) * 0.5 + 0.5;
            const v = (dy / effRadius) * 0.5 + 0.5;
            const sx = Math.max(0, Math.min(spriteSize - 1, Math.round(u * (spriteSize - 1))));
            const sy = Math.max(0, Math.min(spriteSize - 1, Math.round(v * (spriteSize - 1))));
            const sIdx = (sy * spriteSize + sx) * 4;
            const alphaEdge = d > effRadius - 2.5 ? Math.max(0, effRadius - 1.5 - d) : 1;
            const srcAlpha = (avatarSprite[sIdx + 3] / 255) * alphaEdge;
            // Composite over dark obsidian avatar backing so transparent PNGs look crisp
            setPixel(rgba, width, height, x, y, 18, 18, 22, alphaEdge);
            setPixel(
              rgba,
              width,
              height,
              x,
              y,
              avatarSprite[sIdx],
              avatarSprite[sIdx + 1],
              avatarSprite[sIdx + 2],
              srcAlpha
            );
          } else {
            setPixel(rgba, width, height, x, y, 20, 20, 26);
          }
        } else if (d <= effRadius + 2.2) {
          // Solid crimson bezel ring
          setPixel(rgba, width, height, x, y, 185, 28, 28);
        } else if (d >= effRadius + 4.5 && d <= effRadius + 7.2) {
          // Dual rotating orbital telemetry arcs
          const angle = Math.atan2(dy, dx) + Math.PI;
          const rot = (angle + phase) % (Math.PI * 2);
          if (rot < Math.PI * 0.72 || (rot > Math.PI * 1.15 && rot < Math.PI * 1.48)) {
            setPixel(rgba, width, height, x, y, 239, 68, 68, 0.92);
          }
        }
      }
    }

    // 5. Personalized Animated Typography (Chakra Petch + Alexandria in crisp white, with 5x7 fallback)
    const slideOffset = frame < 5 ? (5 - frame) * 6 : 0;
    const textX = 166;
    const displayNum =
      frame < 7
        ? `MEMBER #${String(Math.max(1, Math.round((safeMemberNum * (frame + 1)) / 7))).padStart(4, '0')}`
        : memberStr;
    const badgeW = Math.min(260, displayNum.length * 12 + 26);

    // Crimson header bar + obsidian-crimson badge box
    drawRect(rgba, width, height, textX + slideOffset, 42, 5, 18, 220, 38, 38);
    drawRect(rgba, width, height, textX, 118, badgeW, 30, 24, 24, 30, 0.95);
    drawRect(rgba, width, height, textX, 118, 3, 30, 220, 38, 38);
    drawRect(rgba, width, height, textX, 118, badgeW, 1, 52, 52, 62);
    drawRect(rgba, width, height, textX, 147, badgeW, 1, 52, 52, 62);

    const rawHeadline = (options.headline || '').trim() || 'WELCOME TO GHRAB';
    const rawUsername = (options.username || '').trim() || 'GHRAB MEMBER';
    const rawInviter = (options.inviterName || '').trim();

    if (ensureCustomGifFonts()) {
      const overlay = createCanvas(width, height);
      const octx = overlay.getContext('2d');
      octx.clearRect(0, 0, width, height);
      octx.shadowColor = 'rgba(0, 0, 0, 0.72)';
      octx.shadowBlur = 4;
      octx.shadowOffsetY = 2;

      const drawGhrabSigil = (sx: number, baselineY: number, sizePx: number) => {
        const r = Math.max(4, sizePx * 0.34);
        const cySigil = baselineY - sizePx * 0.34;
        const cxSigil = sx + r + 2;
        octx.save();
        octx.translate(cxSigil, cySigil);
        octx.strokeStyle = '#EF4444';
        octx.lineWidth = Math.max(1.5, sizePx * 0.08);
        octx.beginPath();
        octx.moveTo(0, -r);
        octx.lineTo(r, 0);
        octx.lineTo(0, r);
        octx.lineTo(-r, 0);
        octx.closePath();
        octx.stroke();
        octx.fillStyle = '#FFFFFF';
        octx.beginPath();
        octx.arc(0, 0, Math.max(1.6, r * 0.32), 0, Math.PI * 2);
        octx.fill();
        octx.restore();
        return r * 2 + 5;
      };

      const drawMixed = (
        text: string,
        x: number,
        y: number,
        sizePx: number,
        color: string,
        weight: 'bold' | 'semibold' = 'bold'
      ) => {
        octx.fillStyle = color;
        octx.textAlign = 'left';
        octx.textBaseline = 'alphabetic';
        const latinFamily = weight === 'bold' ? 'Chakra Petch Bold' : 'Chakra Petch SemiBold';
        const arabicFamily = weight === 'bold' ? 'Alexandria Bold' : 'Alexandria SemiBold';
        // Split cleanly into (𖤍) sigil tokens, multi-word Arabic runs (preserving RTL order), and Latin/digit runs
        const runs =
          text.match(/𖤍|[\u0600-\u06FF][\u0600-\u06FF\s]*|[^𖤍\u0600-\u06FF]+/gu) || [text];
        let cursor = x;
        for (const run of runs) {
          if (run === '𖤍') {
            cursor += drawGhrabSigil(cursor, y, sizePx);
            continue;
          }
          const isArabic = /[\u0600-\u06FF]/.test(run);
          octx.fillStyle = color;
          octx.font = `${sizePx}px "${isArabic ? arabicFamily : latinFamily}"`;
          octx.fillText(run, cursor, y);
          cursor += octx.measureText(run).width;
        }
      };

      if (!avatarSprite) {
        octx.fillStyle = '#FFFFFF';
        octx.font = '26px "Chakra Petch Bold", "Alexandria Bold"';
        octx.textAlign = 'center';
        octx.textBaseline = 'middle';
        octx.fillText(initials, cx, cy + 2);
      }

      // Headline (solid crisp white)
      drawMixed(rawHeadline.slice(0, 32), textX + 14 + slideOffset, 57, 17, '#FFFFFF', 'bold');

      // Member username (solid crisp white, Chakra Petch + Alexandria + inline 𖤍 sigil)
      drawMixed(rawUsername.slice(0, 24), textX + slideOffset, 98, 29, '#FFFFFF', 'bold');

      // Member count inside badge
      drawMixed(displayNum, textX + 14, 139, 16, '#FFFFFF', 'bold');

      // Footer / Inviter line
      const footerText = rawInviter
        ? `INVITED BY ${rawInviter.slice(0, 24)}`
        : 'GHRAB  ·  THE GATE  ·  THE ACADEMY';
      drawMixed(footerText, textX, 176, 12, '#D4D4D8', 'semibold');

      const imgData = octx.getImageData(0, 0, width, height);
      alphaCompositeCanvasIntoRgba(rgba, imgData.data, width, height);
    } else {
      if (!avatarSprite) {
        drawText(rgba, width, height, initials, cx - 16, cy - 10, 3, 255, 255, 255);
      }
      drawText(rgba, width, height, headline.slice(0, 24), textX + 14 + slideOffset, 44, 2, 255, 255, 255);
      drawText(rgba, width, height, cleanName.slice(0, 17), textX + slideOffset, 78, 3, 255, 255, 255);
      drawText(rgba, width, height, displayNum, textX + 12, 125, 2, 255, 255, 255);
      const footerLine = cleanInviter
        ? `INVITED BY ${cleanInviter.slice(0, 22)}`
        : 'GHRAB  .  THE GATE  .  THE ACADEMY';
      drawText(rgba, width, height, footerLine, textX, 166, 1, 200, 200, 210);
    }

    // Adaptive 128-color palette keeps real photographic member avatars sharp & faithful
    const palette = quantize(rgba, avatarSprite ? 128 : 64);
    const index = applyPalette(rgba, palette);
    gif.writeFrame(index, width, height, {
      palette,
      delay: delayMs,
      repeat: 0,
    });
  }

  gif.finish();
  return {
    buffer: Buffer.from(gif.bytes()),
    width,
    height,
    frameCount: totalFrames,
    avatarComposited: Boolean(avatarSprite),
  };
}

/**
 * Backward-compatible synchronous helper returning the raw GIF Buffer.
 */
export function generateWelcomeGifBuffer(options: WelcomeGifOptions): Buffer {
  return renderWelcomeGif(options).buffer;
}
