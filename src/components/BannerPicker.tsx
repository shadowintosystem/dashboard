import React, { useRef, useState } from 'react';
import { Check, Eye, EyeOff, Image as ImageIcon, Upload } from 'lucide-react';
import { apiRequest } from '../lib/api';
import {
  GRAB_ASSETS,
  GRAB_BRAND_KIT_BANNERS,
  type BannerFocalPosition,
} from '../lib/assets';
import { bi } from '../i18n/translations';
import type { Language } from '../types/grab';

interface BannerPickerProps {
  language: Language;
  value: string | null;
  position: BannerFocalPosition;
  defaultBanner?: string;
  compact?: boolean;
  onChange: (nextUrl: string | null, nextPosition: BannerFocalPosition) => void;
  onNotify?: (tone: 'success' | 'error' | 'info', text: string) => void;
}

const POSITION_OPTIONS: Array<{ id: BannerFocalPosition; ar: string; en: string }> = [
  { id: 'top', ar: 'أعلى الصورة', en: 'Top' },
  { id: 'center', ar: 'وسط الصورة', en: 'Center' },
  { id: 'bottom', ar: 'أسفل الصورة', en: 'Bottom' },
];

export const BannerPicker: React.FC<BannerPickerProps> = ({
  language,
  value,
  position,
  defaultBanner = GRAB_ASSETS.giveawayBanner,
  compact = false,
  onChange,
  onNotify,
}) => {
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const enabled = Boolean(value);

  const handleFileUpload = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      onNotify?.(
        'error',
        bi(language, 'يرجى اختيار ملف صورة صالح (PNG / JPG / WebP / GIF).', 'Please select a valid image file.')
      );
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      onNotify?.(
        'error',
        bi(language, 'حجم الصورة يتجاوز الحد الأقصى (4 ميجابايت).', 'Image exceeds maximum size (4 MB).')
      );
      return;
    }

    setUploading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () =>
          typeof reader.result === 'string'
            ? resolve(reader.result)
            : reject(new Error('Failed to read image file.'));
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.readAsDataURL(file);
      });

      const uploaded = await apiRequest<{ url: string; bytes: number }>('/api/media/upload', {
        method: 'POST',
        body: { dataUrl },
      });

      onChange(uploaded.url, position);
      onNotify?.(
        'success',
        bi(
          language,
          `تم رفع وحفظ البانر محلياً بنجاح (${Math.round(uploaded.bytes / 1024)} KB).`,
          `Banner uploaded and stored locally (${Math.round(uploaded.bytes / 1024)} KB).`
        )
      );
    } catch (err) {
      onNotify?.(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذر رفع الصورة. تأكد من صلاحية رفع الصور.', 'Failed to upload image.')
      );
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const isCustomUpload = Boolean(value && value.startsWith('/assets/uploads/'));

  return (
    <div className="grab-well p-4 space-y-3.5" data-testid="banner-picker">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-medium text-[#F4F4F6]">
          <ImageIcon className="w-3.5 h-3.5 text-[#DC2626]" />
          <span>{bi(language, 'التحكم بصورة البانر (براند كيت غراب)', 'Banner Media Control (Ghrab Brand Kit)')}</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="banner-toggle-btn"
            onClick={() => onChange(enabled ? null : defaultBanner, position)}
            className={`inline-flex items-center gap-1.5 px-2.5 h-7 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap cursor-pointer ${
              enabled
                ? 'bg-[#B91C1C]/15 border-[#DC2626]/45 text-[#F4F4F6]'
                : 'bg-[#121217] border-white/[0.08] text-[#9A9AA6] hover:text-white'
            }`}
          >
            {enabled ? <Eye className="w-3 h-3 text-[#F87171]" /> : <EyeOff className="w-3 h-3" />}
            <span>{enabled ? bi(language, 'البانر مفعّل', 'Banner On') : bi(language, 'بدون صورة', 'No Banner')}</span>
          </button>

          <label className="inline-flex items-center gap-1.5 px-2.5 h-7 rounded-md bg-[#18181F] hover:bg-[#202029] border border-white/[0.09] text-[11px] font-medium text-[#F4F4F6] cursor-pointer whitespace-nowrap transition-colors">
            <Upload className="w-3 h-3 text-[#DC2626]" />
            <span>
              {uploading
                ? bi(language, 'جارٍ الرفع...', 'Uploading...')
                : bi(language, 'رفع من جهازك', 'Upload Image')}
            </span>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              disabled={uploading}
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleFileUpload(f);
              }}
            />
          </label>
        </div>
      </div>

      {enabled && (
        <>
          {isCustomUpload && value && (
            <div className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-[#121217] border border-[#DC2626]/40">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={value}
                  alt={bi(language, 'بانر مرفوع من جهازك', 'Custom uploaded banner')}
                  className="w-16 h-9 rounded-md object-cover border border-white/[0.08] shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-[#F4F4F6] truncate">
                    {bi(language, 'صورة مخصصة مرفوعة محلياً', 'Custom Local Upload Active')}
                  </div>
                  <div className="text-[10px] text-[#71717A] font-mono truncate" dir="ltr">
                    {value}
                  </div>
                </div>
              </div>
              <span className="text-[10px] font-medium text-[#34D399] shrink-0">
                {bi(language, 'محدد', 'Selected')}
              </span>
            </div>
          )}

          {/* Brand Kit Visual Grid */}
          <div className={`grid ${compact ? 'grid-cols-4' : 'grid-cols-2 sm:grid-cols-4'} gap-2`}>
            {GRAB_BRAND_KIT_BANNERS.map((item) => {
              const selected = value === item.url;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`banner-option-${item.id}`}
                  onClick={() => onChange(item.url, position)}
                  className={`group relative rounded-lg overflow-hidden border text-start transition-all cursor-pointer ${
                    selected
                      ? 'border-[#DC2626] ring-1 ring-[#DC2626]/70'
                      : 'border-white/[0.08] hover:border-white/[0.22]'
                  }`}
                >
                  <div className="relative h-14 w-full bg-[#08080A] overflow-hidden">
                    <img
                      src={item.url}
                      alt={language === 'ar' ? item.nameAr : item.nameEn}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#08080A]/95 via-[#08080A]/25 to-transparent" />
                    {selected && (
                      <span className="absolute top-1.5 end-1.5 w-4 h-4 rounded-full bg-[#B91C1C] text-white flex items-center justify-center shadow">
                        <Check className="w-2.5 h-2.5" />
                      </span>
                    )}
                    <span className="absolute bottom-1 inset-x-1.5 text-[10px] font-medium text-[#F4F4F6] truncate">
                      {language === 'ar' ? item.tagAr : item.tagEn}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Focal Framing Selector */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.065]">
            <span className="text-[11px] text-[#8E8E98]">
              {bi(language, 'محاذاة القص والتركيز داخل البطاقة:', 'Banner Focal Framing:')}
            </span>
            <div className="flex items-center gap-1">
              {POSITION_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`banner-pos-${opt.id}`}
                  onClick={() => onChange(value, opt.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] transition-colors cursor-pointer ${
                    position === opt.id
                      ? 'bg-[#B91C1C] text-white font-medium'
                      : 'bg-[#121217] text-[#9A9AA6] hover:text-white border border-white/[0.075]'
                  }`}
                >
                  {language === 'ar' ? opt.ar : opt.en}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
