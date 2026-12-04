import React, { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { GRAB_ASSETS, type BannerFocalPosition } from '../lib/assets';

interface PreviewButton {
  label: string;
  style?: 'primary' | 'secondary' | 'danger';
}

interface ComponentsV2PreviewProps {
  channelName: string;
  title: string;
  body: string;
  footer?: string;
  bannerUrl?: string | null;
  bannerPosition?: BannerFocalPosition;
  buttons?: PreviewButton[];
  selectPlaceholder?: string;
  selectOptions?: string[];
  onButtonClick?: (label: string) => void;
}

const POSITION_CLASS: Record<BannerFocalPosition, string> = {
  top: 'object-top',
  center: 'object-center',
  bottom: 'object-bottom',
};

export const ComponentsV2Preview: React.FC<ComponentsV2PreviewProps> = ({
  channelName,
  title,
  body,
  footer,
  bannerUrl,
  bannerPosition = 'center',
  buttons = [],
  selectPlaceholder,
  selectOptions = [],
  onButtonClick,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [bannerUrl]);

  const effectiveBanner = bannerUrl ? (imgFailed ? GRAB_ASSETS.announcementBanner : bannerUrl) : null;

  return (
    <div className="bg-[#0B0B0F] border border-white/[0.08] rounded-xl overflow-hidden">
      <div className="px-4 py-2.5 border-b border-white/[0.07] flex items-center justify-between text-xs text-[#8E8E98]">
        <span className="font-mono" dir="ltr">{channelName}</span>
        <span dir="ltr" className="text-[11px] text-[#6B6B76]">Discord Components V2</span>
      </div>

      <div className="p-4">
        <div className="flex items-start gap-3">
          <img
            src={GRAB_ASSETS.logo}
            alt="Ghrab Bot Avatar"
            referrerPolicy="no-referrer"
            className="w-9 h-9 rounded-full object-cover border border-white/[0.1] bg-[#08080A] shrink-0"
          />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 text-xs mb-2">
              <span className="font-semibold text-[#F4F4F6]">Ghrab · غراب</span>
              <span className="text-[#6B6B76]" aria-hidden="true">·</span>
              <span className="text-[11px] text-[#8E8E98] font-mono">APP</span>
            </div>

            {/* Components V2 Container */}
            <div className="bg-[#121217] border border-[#DC2626]/30 rounded-lg overflow-hidden">
              <div className="h-[2px] w-full bg-[#B91C1C]" />
              {effectiveBanner && (
                <div className="relative h-40 w-full overflow-hidden border-b border-white/[0.07] bg-[#08080A]">
                  <img
                    src={effectiveBanner}
                    alt="Components V2 media banner"
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className={`w-full h-full object-cover ${POSITION_CLASS[bannerPosition] ?? 'object-center'}`}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#121217] via-transparent to-transparent" />
                </div>
              )}

              <div className="p-4 space-y-3">
                <div className="text-sm font-semibold text-[#F4F4F6] font-display">
                  𖤍・{title}
                </div>
                <p className="text-[13px] text-[#D4D4D8] whitespace-pre-wrap leading-relaxed">
                  {body}
                </p>

                {selectPlaceholder && (
                  <div className="pt-2.5 border-t border-white/[0.07]">
                    <div className="w-full bg-[#0B0B0F] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#A1A1AA] flex items-center justify-between">
                      <span>{selectPlaceholder}</span>
                      <ChevronDown className="w-3.5 h-3.5 text-[#71717A]" />
                    </div>
                    {selectOptions.length > 0 && (
                      <div className="mt-1.5 text-xs text-[#71717A]">
                        {selectOptions.join(' · ')}
                      </div>
                    )}
                  </div>
                )}

                {buttons.length > 0 && (
                  <div className="pt-2.5 border-t border-white/[0.07] flex flex-wrap gap-2">
                    {buttons.map((btn, i) => (
                      <button
                        key={`${btn.label}-${i}`}
                        type="button"
                        onClick={() => onButtonClick?.(btn.label)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          btn.style === 'primary'
                            ? 'bg-[#B91C1C] hover:bg-[#DC2626] text-white'
                            : btn.style === 'danger'
                              ? 'bg-[#7F1D1D] hover:bg-[#991B1B] text-white'
                              : 'bg-[#18181F] hover:bg-[#202029] text-[#F4F4F6] border border-white/[0.09]'
                        }`}
                      >
                        {btn.label}
                      </button>
                    ))}
                  </div>
                )}

                {footer && (
                  <div className="pt-2 border-t border-white/[0.07] text-[11px] text-[#71717A]">
                    {footer}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
