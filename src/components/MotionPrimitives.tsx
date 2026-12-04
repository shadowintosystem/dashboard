import React, { useCallback, useRef, useState } from 'react';
import { motion } from 'motion/react';

export const GHRAB_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

interface FadeSlideInProps {
  children: React.ReactNode;
  delay?: number;
  y?: number;
  className?: string;
}

/** Smooth compositor-only entrance animation (transform + opacity). */
export const FadeSlideIn: React.FC<FadeSlideInProps> = ({
  children,
  delay = 0,
  y = 12,
  className = '',
}) => (
  <motion.div
    initial={{ opacity: 0, y }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.34, delay, ease: GHRAB_EASE }}
    className={className}
  >
    {children}
  </motion.div>
);

interface StaggerGroupProps {
  children: React.ReactNode;
  className?: string;
  staggerDelay?: number;
}

export const StaggerGroup: React.FC<StaggerGroupProps> = ({
  children,
  className = '',
  staggerDelay = 0.055,
}) => (
  <motion.div
    initial="hidden"
    animate="visible"
    variants={{
      hidden: {},
      visible: {
        transition: {
          staggerChildren: staggerDelay,
        },
      },
    }}
    className={className}
  >
    {children}
  </motion.div>
);

export const StaggerItem: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = '',
}) => (
  <motion.div
    variants={{
      hidden: { opacity: 0, y: 12 },
      visible: {
        opacity: 1,
        y: 0,
        transition: { duration: 0.32, ease: GHRAB_EASE },
      },
    }}
    className={className}
  >
    {children}
  </motion.div>
);

interface TiltSpotlightCardProps {
  children: React.ReactNode;
  className?: string;
  maxTilt?: number;
  onClick?: () => void;
  as?: 'div' | 'button' | 'section';
  spotlightColor?: string;
}

/**
 * Interactive 3D mouse-tilting surface with cursor-following radial spotlight glow.
 * Uses compositor-only CSS transforms + radial gradient sheen, gracefully static on touch/reduced motion.
 */
export const TiltSpotlightCard: React.FC<TiltSpotlightCardProps> = ({
  children,
  className = '',
  maxTilt = 6.5,
  onClick,
  as = 'div',
  spotlightColor = 'rgba(220, 38, 38, 0.16)',
}) => {
  const cardRef = useRef<HTMLElement | null>(null);
  const [tiltStyle, setTiltStyle] = useState<{
    rx: number;
    ry: number;
    spotX: number;
    spotY: number;
    hovered: boolean;
  }>({ rx: 0, ry: 0, spotX: 50, spotY: 50, hovered: false });

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (e.pointerType === 'touch') return;
      const el = cardRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const relX = (e.clientX - rect.left) / rect.width;
      const relY = (e.clientY - rect.top) / rect.height;
      const ry = (relX - 0.5) * (maxTilt * 2);
      const rx = (0.5 - relY) * (maxTilt * 2);

      setTiltStyle({
        rx,
        ry,
        spotX: relX * 100,
        spotY: relY * 100,
        hovered: true,
      });
    },
    [maxTilt]
  );

  const handlePointerLeave = useCallback(() => {
    setTiltStyle((prev) => ({ ...prev, rx: 0, ry: 0, hovered: false }));
  }, []);

  const transform = tiltStyle.hovered
    ? `perspective(920px) rotateX(${tiltStyle.rx.toFixed(2)}deg) rotateY(${tiltStyle.ry.toFixed(2)}deg) translate3d(0, -2px, 0)`
    : 'perspective(920px) rotateX(0deg) rotateY(0deg) translate3d(0, 0, 0)';

  const Tag = (onClick ? 'button' : as) as React.ElementType;

  return (
    <Tag
      ref={cardRef}
      type={Tag === 'button' ? 'button' : undefined}
      onClick={onClick}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      style={{
        transform,
        transition: tiltStyle.hovered
          ? 'transform 110ms cubic-bezier(0.16, 1, 0.3, 1), border-color 180ms ease, box-shadow 180ms ease'
          : 'transform 420ms cubic-bezier(0.16, 1, 0.3, 1), border-color 220ms ease, box-shadow 220ms ease',
        willChange: 'transform',
      }}
      className={`relative overflow-hidden grab-surface-3d ${className}`}
    >
      {/* Dynamic cursor-tracking spotlight aura */}
      <span
        aria-hidden="true"
        style={{
          opacity: tiltStyle.hovered ? 1 : 0,
          background: `radial-gradient(300px circle at ${tiltStyle.spotX}% ${tiltStyle.spotY}%, ${spotlightColor}, transparent 72%)`,
        }}
        className="pointer-events-none absolute inset-0 transition-opacity duration-200 z-0"
      />
      {/* Top specular border highlight that tracks horizontal cursor */}
      <span
        aria-hidden="true"
        style={{
          opacity: tiltStyle.hovered ? 0.9 : 0,
          background: `radial-gradient(180px circle at ${tiltStyle.spotX}% 0%, rgba(248, 113, 113, 0.45), transparent 70%)`,
        }}
        className="pointer-events-none absolute inset-x-0 top-0 h-[1px] transition-opacity duration-200 z-10"
      />
      <div className="relative z-10 h-full">{children}</div>
    </Tag>
  );
};
