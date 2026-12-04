import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { TiltSpotlightCard } from './MotionPrimitives';
import type { Language } from '../types/grab';

/* ============================================================================
   Panel — Single-elevation SaaS surface with optional header & action slot
   ============================================================================ */
interface PanelProps {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  noPadding?: boolean;
}

export const Panel: React.FC<PanelProps> = ({
  title,
  subtitle,
  icon: Icon,
  action,
  children,
  className = '',
  bodyClassName = '',
  noPadding = false,
}) => (
  <section className={`grab-surface overflow-hidden transition-colors duration-200 hover:border-white/[0.11] ${className}`}>
    {(title || action) && (
      <div className="px-5 py-4 border-b border-white/[0.065] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          {Icon && (
            <span className="w-7 h-7 rounded-lg bg-white/[0.04] border border-white/[0.07] flex items-center justify-center shrink-0 mt-0.5">
              <Icon className="w-3.5 h-3.5 text-[#DC2626]" />
            </span>
          )}
          <div className="min-w-0">
            {title && (
              <h2 className="text-sm font-semibold text-[#FFFFFF] font-display leading-snug">
                {title}
              </h2>
            )}
          </div>
        </div>
        {action && <div className="shrink-0 flex items-center gap-2">{action}</div>}
      </div>
    )}
    <div className={noPadding ? bodyClassName : `p-5 ${bodyClassName}`}>{children}</div>
  </section>
);

/* ============================================================================
   KpiCard — Interactive 3D tilt + spotlight metric tile with tabular figures
   ============================================================================ */
interface KpiCardProps {
  label: string;
  value: string | number;
  subtext?: string;
  icon?: React.ComponentType<{ className?: string }>;
  accent?: 'default' | 'crimson' | 'emerald' | 'amber';
  valueDir?: 'ltr' | 'rtl';
  onClick?: () => void;
  className?: string;
}

const ACCENT_VALUE_CLASS: Record<NonNullable<KpiCardProps['accent']>, string> = {
  default: 'text-[#F4F4F6]',
  crimson: 'text-[#F87171]',
  emerald: 'text-[#34D399]',
  amber: 'text-[#FBBF24]',
};

const ACCENT_SPOTLIGHT: Record<NonNullable<KpiCardProps['accent']>, string> = {
  default: 'rgba(220, 38, 38, 0.14)',
  crimson: 'rgba(220, 38, 38, 0.22)',
  emerald: 'rgba(52, 211, 153, 0.16)',
  amber: 'rgba(251, 191, 36, 0.16)',
};

export const KpiCard: React.FC<KpiCardProps> = ({
  label,
  value,
  subtext,
  icon: Icon,
  accent = 'default',
  valueDir,
  onClick,
  className = '',
}) => {
  const inferredDir =
    valueDir ??
    (typeof value === 'string' &&
    (/^[/+#@]/.test(value.trim()) || /^[A-Za-z0-9.,/:+%# -]+$/.test(value.trim()))
      ? 'ltr'
      : undefined);

  return (
    <TiltSpotlightCard
      as="div"
      onClick={onClick}
      maxTilt={6}
      spotlightColor={ACCENT_SPOTLIGHT[accent]}
      className={`grab-surface p-5 text-start w-full group ${
        onClick
          ? 'hover:border-[#DC2626]/35 hover:bg-[#15151C] cursor-pointer'
          : 'hover:border-white/[0.13]'
      } ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#8E8E98] truncate">{label}</span>
        {Icon ? (
          <span className="w-7 h-7 rounded-lg bg-white/[0.035] border border-white/[0.06] flex items-center justify-center shrink-0 text-[#A1A1AA] group-hover:text-[#F87171] group-hover:border-[#DC2626]/35 group-hover:bg-[#B91C1C]/10 transition-all duration-200">
            <Icon className="w-3.5 h-3.5" />
          </span>
        ) : onClick ? (
          <ArrowUpRight className="w-3.5 h-3.5 text-[#6B6B76] group-hover:text-[#F4F4F6] transition-colors shrink-0" />
        ) : null}
      </div>
      <div
        className={`text-2xl sm:text-[26px] font-bold font-mono tabular-nums mt-2.5 tracking-tight leading-none ${ACCENT_VALUE_CLASS[accent]}`}
      >
        <span dir={inferredDir} className={inferredDir ? 'inline-block' : undefined}>
          {value}
        </span>
      </div>
      {subtext && (
        <div className="text-xs text-[#71717A] mt-2 leading-snug truncate">{subtext}</div>
      )}
    </TiltSpotlightCard>
  );
};

/* ============================================================================
   PageBanner — Refined GRAB Brand Kit header banner (directional scrim, crisp)
   ============================================================================ */
interface PageBannerProps {
  imageSrc: string;
  imageAlt: string;
  language: Language;
  title: string;
  subtitle: string;
  meta?: string;
  icon?: React.ComponentType<{ className?: string }>;
  crestSrc?: string;
  action?: React.ReactNode;
  heightClass?: string;
}

export const PageBanner: React.FC<PageBannerProps> = ({
  imageSrc,
  imageAlt,
  language,
  title,
  subtitle,
  meta,
  icon: Icon,
  crestSrc,
  action,
  heightClass = 'min-h-[144px] sm:min-h-[164px]',
}) => (
  <div className={`relative rounded-xl overflow-hidden border border-white/[0.08] bg-[#0B0B0F] ${heightClass} flex items-end`}>
    <img
      src={imageSrc}
      alt={imageAlt}
      className="absolute inset-0 w-full h-full object-cover object-center opacity-55"
    />
    <div
      className={`absolute inset-0 ${
        language === 'ar'
          ? 'bg-gradient-to-l from-[#08080A]/95 via-[#0B0B0F]/75 to-[#08080A]/30'
          : 'bg-gradient-to-r from-[#08080A]/95 via-[#0B0B0F]/75 to-[#08080A]/30'
      }`}
    />
    <div className="absolute inset-0 bg-gradient-to-t from-[#08080A]/90 via-transparent to-transparent" />
    <div className="relative z-10 w-full p-5 sm:px-6 sm:py-5 flex flex-wrap items-end justify-between gap-4">
      <div className="flex items-start gap-3.5 max-w-2xl min-w-0">
        {crestSrc ? (
          <img
            src={crestSrc}
            alt="Ghrab Crest"
            className="w-11 h-11 rounded-lg object-cover border border-white/[0.14] bg-[#08080A] shrink-0 hidden sm:block"
          />
        ) : Icon ? (
          <div className="w-10 h-10 rounded-lg bg-[#B91C1C]/20 border border-[#DC2626]/35 flex items-center justify-center shrink-0 hidden sm:flex">
            <Icon className="w-5 h-5 text-[#F87171]" />
          </div>
        ) : null}
        <div className="min-w-0 space-y-2">
          {meta && (
            <div>
              <span className="graffiti-badge">{meta}</span>
            </div>
          )}
          <h2 className="graffiti-title text-xl sm:text-2xl">
            {title}
          </h2>
        </div>
      </div>
      {action && <div className="shrink-0 flex items-center gap-2">{action}</div>}
    </div>
  </div>
);

/* ============================================================================
   SegmentedControl — Unified accessible filter & view switcher
   ============================================================================ */
interface SegmentedOption<T extends string> {
  id: T;
  label: string;
  count?: number;
  icon?: React.ComponentType<{ className?: string }>;
  testId?: string;
}

interface SegmentedControlProps<T extends string> {
  options: ReadonlyArray<{
    id: NoInfer<T>;
    label: string;
    count?: number;
    icon?: React.ComponentType<{ className?: string }>;
    testId?: string;
  }>;
  value: T;
  onChange: (next: NoInfer<T>) => void;
  className?: string;
}

export function SegmentedControl<const T extends string>({
  options,
  value,
  onChange,
  className = '',
}: SegmentedControlProps<T>) {
  return (
    <div
      className={`inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#0B0B0F] border border-white/[0.075] ${className}`}
      role="tablist"
    >
      {options.map((opt) => {
        const active = value === opt.id;
        const Icon = opt.icon;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={active}
            data-testid={opt.testId}
            onClick={() => onChange(opt.id)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
              active
                ? 'bg-[#B91C1C] text-white shadow-sm'
                : 'text-[#9A9AA6] hover:text-[#F4F4F6] hover:bg-white/[0.04]'
            }`}
          >
            {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
            <span>{opt.label}</span>
            {typeof opt.count === 'number' && (
              <span
                className={`text-[11px] font-mono tabular-nums ${
                  active ? 'text-white/80' : 'text-[#6B6B76]'
                }`}
              >
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ============================================================================
   ToggleSwitch — Accessible sleek boolean switch
   ============================================================================ */
interface ToggleSwitchProps {
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
  label?: string;
  ariaLabel?: string;
  testId?: string;
}

export const ToggleSwitch: React.FC<ToggleSwitchProps> = ({
  checked,
  onChange,
  disabled = false,
  label,
  ariaLabel,
  testId,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel || label}
    data-testid={testId}
    disabled={disabled}
    onClick={onChange}
    className="inline-flex items-center gap-2.5 group cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
  >
    {label && (
      <span
        className={`text-xs font-medium transition-colors whitespace-nowrap ${
          checked ? 'text-[#34D399]' : 'text-[#71717A] group-hover:text-[#A1A1AA]'
        }`}
      >
        {label}
      </span>
    )}
    <span
      className={`relative inline-flex h-5 w-9 items-center rounded-full border transition-colors duration-150 ${
        checked
          ? 'bg-[#B91C1C] border-[#DC2626]/60'
          : 'bg-[#18181F] border-white/[0.12] group-hover:border-white/[0.2]'
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform duration-150 ${
          checked ? 'ltr:translate-x-[18px] rtl:-translate-x-[18px]' : 'ltr:translate-x-[3px] rtl:-translate-x-[3px]'
        }`}
      />
    </span>
  </button>
);

/* ============================================================================
   EmptyState — Clean, calm empty view with optional action
   ============================================================================ */
interface EmptyStateProps {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon,
  title,
  description,
  action,
}) => (
  <div className="py-12 px-6 text-center flex flex-col items-center justify-center">
    <div className="w-11 h-11 rounded-xl bg-white/[0.035] border border-white/[0.075] flex items-center justify-center mb-3.5">
      <Icon className="w-5 h-5 text-[#71717A]" />
    </div>
    <p className="text-sm font-medium text-[#E4E4E9]">{title}</p>
    {description && (
      <p className="text-xs text-[#71717A] mt-1 max-w-md leading-relaxed">{description}</p>
    )}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

/* ============================================================================
   Skeleton Loaders — Consistent shimmerless calm loading placeholders
   ============================================================================ */
export const SkeletonCards: React.FC<{ count?: number; cols?: string }> = ({
  count = 4,
  cols = 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4',
}) => (
  <div className={`grid ${cols} gap-4`} aria-busy="true">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="grab-surface p-5 space-y-3">
        <div className="h-3 w-24 rounded bg-white/[0.06]" />
        <div className="h-7 w-20 rounded bg-white/[0.08]" />
        <div className="h-3 w-36 rounded bg-white/[0.04]" />
      </div>
    ))}
  </div>
);

export const SkeletonTableRows: React.FC<{ rows?: number; cols?: number }> = ({
  rows = 5,
  cols = 5,
}) => (
  <>
    {Array.from({ length: rows }).map((_, r) => (
      <tr key={r} className="border-b border-white/[0.05]">
        {Array.from({ length: cols }).map((__, c) => (
          <td key={c} className="px-4 py-3.5">
            <div
              className="h-3.5 rounded bg-white/[0.06]"
              style={{ width: `${55 + ((r * 17 + c * 23) % 35)}%` }}
            />
          </td>
        ))}
      </tr>
    ))}
  </>
);
