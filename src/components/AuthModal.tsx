import React, { useEffect, useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { apiRequest, setSessionToken } from '../lib/api';
import { GRAB_ASSETS } from '../lib/assets';
import { bi } from '../i18n/translations';
import type { AuthUserClient, BootstrapStatus, Language } from '../types/grab';

interface AuthModalProps {
  open: boolean;
  language: Language;
  bootstrap: BootstrapStatus | null;
  onClose: () => void;
  onAuthenticated: (user: AuthUserClient, bootstrap: BootstrapStatus) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  language,
  bootstrap,
  onClose,
  onAuthenticated,
}) => {
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('طارق المنصور');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      const origin = event.origin;
      if (origin !== window.location.origin && !origin.endsWith('.run.app') && !origin.includes('localhost')) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        if (typeof event.data.token === 'string') {
          setSessionToken(event.data.token);
        }
        try {
          const data = await apiRequest<{ user: AuthUserClient | null; bootstrap: BootstrapStatus }>('/api/auth/me');
          if (data.user) {
            onAuthenticated(data.user, data.bootstrap);
            onClose();
          }
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : bi(language, 'تعذّر تحميل الجلسة المصادق عليها.', 'Failed to load authenticated session.')
          );
        }
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [language, onAuthenticated, onClose]);

  if (!open) return null;

  const isFirstRunClaim = Boolean(bootstrap && !bootstrap.claimed && !bootstrap.envPasscodeSet);

  const handleDiscordOAuth = async () => {
    setError(null);
    try {
      const origin = encodeURIComponent(window.location.origin);
      const { url } = await apiRequest<{ url: string }>(`/api/auth/discord/url?origin=${origin}`);
      const popup = window.open(url, 'grab_discord_oauth', 'width=560,height=720');
      if (!popup) {
        setError(
          bi(
            language,
            'حظر المتصفح النافذة المنبثقة. الرجاء السماح بالنوافذ المنبثقة لتسجيل الدخول عبر ديسكورد.',
            'Popup was blocked by your browser. Please allow popups for Discord OAuth2 sign-in.'
          )
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : bi(language, 'لم يتم إعداد Discord OAuth2 بعد.', 'Discord OAuth2 is not configured yet.')
      );
    }
  };

  const handleOwnerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (isFirstRunClaim && password.length < 8) {
      setError(
        bi(
          language,
          'اختر رمز مرور آمن للمالك لا يقل عن 8 أحرف.',
          'Choose a secure Owner passcode of at least 8 characters.'
        )
      );
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{
        token: string;
        user: AuthUserClient;
        bootstrap: BootstrapStatus;
      }>('/api/auth/owner-access', {
        method: 'POST',
        body: { password, displayName: isFirstRunClaim ? displayName : undefined },
      });
      setSessionToken(res.token);
      setPassword('');
      onAuthenticated(res.user, res.bootstrap);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : bi(language, 'فشلت المصادقة.', 'Authentication failed.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md grab-surface overflow-hidden shadow-2xl">
        <div className="h-[2px] w-full bg-[#DC2626]" />
        <div className="px-6 py-4 border-b border-white/[0.07] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src={GRAB_ASSETS.logo}
              alt="Ghrab logo"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-cover border border-white/[0.1]"
            />
            <h2 id="auth-modal-title" className="text-base font-semibold text-[#F4F4F6] font-display">
              {isFirstRunClaim
                ? bi(language, 'تفعيل صلاحية مالك غراب', 'Claim Ghrab Owner Access')
                : bi(language, 'تسجيل الدخول إلى غراب', 'Sign In to Ghrab')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={bi(language, 'إغلاق نافذة تسجيل الدخول', 'Close sign in dialog')}
            className="p-1.5 rounded-lg text-[#8E8E98] hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Discord OAuth2 Flow */}
          <div>
            <button
              type="button"
              onClick={handleDiscordOAuth}
              className="grab-btn-secondary w-full h-10"
            >
              <ShieldCheck className="w-4 h-4 text-[#DC2626]" />
              <span>{bi(language, 'المتابعة عبر Discord OAuth2', 'Continue with Discord OAuth2')}</span>
            </button>
          </div>

          <div className="flex items-center gap-3 text-[11px] text-[#6B6B76]">
            <div className="h-px flex-1 bg-white/[0.07]" />
            <span>{bi(language, 'أو عبر رمز المالك', 'Or via Owner Passcode')}</span>
            <div className="h-px flex-1 bg-white/[0.07]" />
          </div>

          <form onSubmit={handleOwnerSubmit} className="space-y-4">

            {isFirstRunClaim && (
              <div>
                <label htmlFor="owner-display-name" className="grab-label">
                  {bi(language, 'الاسم الظاهر للمالك', 'Owner Display Name')}
                </label>
                <input
                  id="owner-display-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                  className="grab-input"
                />
              </div>
            )}

            <div>
              <label htmlFor="owner-passcode" className="grab-label">
                {isFirstRunClaim
                  ? bi(language, 'أنشئ رمز مرور المالك (8 أحرف على الأقل)', 'Create Owner Passcode (min 8 chars)')
                  : bi(language, 'أدخل رمز مرور المالك', 'Enter Owner Passcode')}
              </label>
              <input
                id="owner-passcode"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                required
                className="grab-input"
              />
            </div>

            {error && (
              <p className="text-xs text-[#FCA5A5] bg-[#7F1D1D]/25 border border-[#DC2626]/40 rounded-lg px-3.5 py-2.5">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="grab-btn-primary w-full h-10"
            >
              {submitting
                ? bi(language, 'جارٍ التحقق...', 'Verifying...')
                : isFirstRunClaim
                  ? bi(language, 'تفعيل صلاحية المالك', 'Claim Owner Access')
                  : bi(language, 'دخول بصلاحية المالك', 'Sign In as Owner')}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
