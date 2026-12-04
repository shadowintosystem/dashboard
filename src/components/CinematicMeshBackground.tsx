import React, { useEffect, useRef } from 'react';

interface CinematicMeshBackgroundProps {
  /** 'portal' for rich immersive entry gate, 'workspace' for subtle dashboard ambiance */
  variant?: 'portal' | 'workspace';
  className?: string;
}

interface DriftNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  crimson: boolean;
}

/**
 * Cinematic animated HTML5 Canvas mesh & volumetric aurora backdrop with
 * silky mouse-tracking crimson spotlight illumination.
 * Serves as an ultra-lightweight, zero-404 alternative to heavy background video.
 */
export const CinematicMeshBackground: React.FC<CinematicMeshBackgroundProps> = ({
  variant = 'workspace',
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef({
    targetX: 0.5,
    targetY: 0.35,
    currentX: 0.5,
    currentY: 0.35,
    active: false,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const isPortal = variant === 'portal';

    let width = 0;
    let height = 0;
    let dpr = 1;
    let frameId = 0;
    let startTime = performance.now();

    const nodeCount = isPortal ? 36 : 24;
    const nodes: DriftNode[] = [];

    const initNodes = (w: number, h: number) => {
      nodes.length = 0;
      for (let i = 0; i < nodeCount; i++) {
        const angle = (i / nodeCount) * Math.PI * 2;
        const speed = 0.14 + ((i * 19) % 10) * 0.025;
        nodes.push({
          x: ((i * 137.5) % 100) / 100 * w,
          y: ((i * 73.1 + 19) % 100) / 100 * h,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          radius: 1.1 + (i % 3) * 0.55,
          crimson: i % 3 === 0,
        });
      }
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(rect.width || window.innerWidth, 320);
      height = Math.max(rect.height || window.innerHeight, 320);
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (nodes.length === 0) initNodes(width, height);
    };

    resize();
    window.addEventListener('resize', resize, { passive: true });

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerRef.current.targetX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      pointerRef.current.targetY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      pointerRef.current.active = true;
    };

    const onPointerLeave = () => {
      pointerRef.current.active = false;
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerleave', onPointerLeave, { passive: true });

    const drawFrame = (now: number) => {
      const t = (now - startTime) * 0.001;

      // Smoothly interpolate spotlight coordinates
      const p = pointerRef.current;
      const idleX = 0.52 + Math.sin(t * 0.25) * 0.16;
      const idleY = 0.34 + Math.cos(t * 0.2) * 0.1;
      const tx = p.active ? p.targetX : idleX;
      const ty = p.active ? p.targetY : idleY;
      p.currentX += (tx - p.currentX) * 0.065;
      p.currentY += (ty - p.currentY) * 0.065;

      ctx.clearRect(0, 0, width, height);

      // 1. Volumetric Drifting Obsidian/Crimson Aurora Orbs
      const orb1X = width * (0.22 + Math.sin(t * 0.22) * 0.08);
      const orb1Y = height * (0.24 + Math.cos(t * 0.18) * 0.07);
      const orb1R = Math.max(width, height) * (isPortal ? 0.48 : 0.42);
      const g1 = ctx.createRadialGradient(orb1X, orb1Y, 0, orb1X, orb1Y, orb1R);
      g1.addColorStop(0, isPortal ? 'rgba(185, 28, 28, 0.20)' : 'rgba(185, 28, 28, 0.10)');
      g1.addColorStop(0.55, isPortal ? 'rgba(127, 29, 29, 0.07)' : 'rgba(127, 29, 29, 0.035)');
      g1.addColorStop(1, 'rgba(8, 8, 10, 0)');
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, width, height);

      const orb2X = width * (0.8 + Math.cos(t * 0.17) * 0.08);
      const orb2Y = height * (0.72 + Math.sin(t * 0.21) * 0.08);
      const orb2R = Math.max(width, height) * 0.44;
      const g2 = ctx.createRadialGradient(orb2X, orb2Y, 0, orb2X, orb2Y, orb2R);
      g2.addColorStop(0, isPortal ? 'rgba(153, 27, 27, 0.16)' : 'rgba(153, 27, 27, 0.075)');
      g2.addColorStop(0.5, 'rgba(30, 30, 42, 0.05)');
      g2.addColorStop(1, 'rgba(8, 8, 10, 0)');
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, width, height);

      // 2. Flowing Cinematic Perspective Mesh Wave Lines
      const lineCount = isPortal ? 7 : 5;
      ctx.lineWidth = 1;
      for (let i = 0; i < lineCount; i++) {
        const baseY = height * (0.18 + (i / (lineCount - 1)) * 0.68);
        ctx.beginPath();
        const segments = 24;
        for (let s = 0; s <= segments; s++) {
          const ratio = s / segments;
          const x = ratio * width;
          const wave =
            Math.sin(ratio * 4.2 + t * (0.45 + i * 0.06) + i * 0.9) * (isPortal ? 22 : 14) +
            Math.cos(ratio * 2.5 - t * 0.3 + i) * 10;
          const y = baseY + wave;
          if (s === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle =
          i % 2 === 0
            ? isPortal
              ? 'rgba(220, 38, 38, 0.085)'
              : 'rgba(220, 38, 38, 0.045)'
            : isPortal
              ? 'rgba(255, 255, 255, 0.04)'
              : 'rgba(255, 255, 255, 0.025)';
        ctx.stroke();
      }

      // 3. Mouse-Following Spotlight Glow
      const spotX = p.currentX * width;
      const spotY = p.currentY * height;
      const spotR = isPortal ? 390 : 320;
      const spotGrad = ctx.createRadialGradient(spotX, spotY, 0, spotX, spotY, spotR);
      spotGrad.addColorStop(0, isPortal ? 'rgba(220, 38, 38, 0.18)' : 'rgba(220, 38, 38, 0.10)');
      spotGrad.addColorStop(0.45, isPortal ? 'rgba(185, 28, 28, 0.06)' : 'rgba(185, 28, 28, 0.035)');
      spotGrad.addColorStop(1, 'rgba(8, 8, 10, 0)');
      ctx.fillStyle = spotGrad;
      ctx.fillRect(0, 0, width, height);

      // 4. Subtle Constellation Nodes Illuminated Near Cursor
      const maxLinkDist = isPortal ? 145 : 120;
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (!reducedMotion) {
          n.x += n.vx;
          n.y += n.vy;
          if (n.x < -10) n.x = width + 10;
          if (n.x > width + 10) n.x = -10;
          if (n.y < -10) n.y = height + 10;
          if (n.y > height + 10) n.y = -10;
        }

        const dxSpot = n.x - spotX;
        const dySpot = n.y - spotY;
        const distSpot = Math.hypot(dxSpot, dySpot);
        const proximity = Math.max(0, 1 - distSpot / 300);

        for (let j = i + 1; j < nodes.length; j++) {
          const m = nodes[j];
          const d = Math.hypot(n.x - m.x, n.y - m.y);
          if (d < maxLinkDist) {
            const alpha = (1 - d / maxLinkDist) * (isPortal ? 0.11 : 0.055 + proximity * 0.07);
            ctx.beginPath();
            ctx.moveTo(n.x, n.y);
            ctx.lineTo(m.x, m.y);
            ctx.strokeStyle =
              n.crimson || m.crimson
                ? `rgba(220, 38, 38, ${alpha.toFixed(3)})`
                : `rgba(244, 244, 246, ${(alpha * 0.65).toFixed(3)})`;
            ctx.lineWidth = 0.75;
            ctx.stroke();
          }
        }

        const dotAlpha = (isPortal ? 0.28 : 0.16) + proximity * 0.48;
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.radius + proximity * 0.85, 0, Math.PI * 2);
        ctx.fillStyle = n.crimson
          ? `rgba(248, 113, 113, ${dotAlpha.toFixed(3)})`
          : `rgba(228, 228, 231, ${(dotAlpha * 0.75).toFixed(3)})`;
        ctx.fill();
      }
    };

    if (reducedMotion) {
      drawFrame(startTime);
    } else {
      const loop = (now: number) => {
        if (document.visibilityState !== 'hidden') {
          drawFrame(now);
        }
        frameId = requestAnimationFrame(loop);
      };
      frameId = requestAnimationFrame(loop);
    }

    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerleave', onPointerLeave);
    };
  }, [variant]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid={`cinematic-bg-${variant}`}
      className={`pointer-events-none select-none ${className}`}
    />
  );
};
