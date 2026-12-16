import React, { useState } from 'react';
import { ArrowRight, Shield } from 'lucide-react';
import { formatAuthErrorAr, signInWithApple, signInWithGoogle } from '../lib/firebase';
import { soundFx } from '../lib/sound';

interface AuthScreenProps {
  onSuccess: () => void;
  onContinueAsGuest: () => void;
  isModalOverlay?: boolean;
}

function GoogleLogoIcon() {
  return (
    <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.8 9.1-9.2 0-.6-.1-1.1-.2-1.6H12z"
      />
      <path
        fill="#34A853"
        d="M3.6 7.5l3.2 2.3C7.7 7.6 9.7 6 12 6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5c-3.7 0-6.9 2.1-8.4 5z"
      />
      <path
        fill="#FBBC05"
        d="M12 21.5c2.6 0 4.8-.9 6.4-2.3l-3-2.5c-.8.6-1.9 1-3.4 1-2.6 0-4.8-1.7-5.6-4.1l-3.2 2.5c1.5 3.2 4.8 5.4 8.8 5.4z"
      />
      <path
        fill="#4285F4"
        d="M21.1 12.3c0-.6-.1-1.1-.2-1.6H12v3.9h5.5c-.3 1.4-1.1 2.5-2.1 3.2l3 2.5c1.8-1.6 2.7-4 2.7-8z"
      />
    </svg>
  );
}

function AppleLogoIcon() {
  return (
    <svg className="w-5 h-5 shrink-0 fill-current" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
    </svg>
  );
}

export function AuthScreen({
  onSuccess,
  onContinueAsGuest,
  isModalOverlay = false,
}: AuthScreenProps) {
  const [loadingProvider, setLoadingProvider] = useState<'google' | 'apple' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleGoogle = async () => {
    soundFx.playTick();
    setErrorMsg(null);
    setLoadingProvider('google');
    try {
      const signedIn = await signInWithGoogle();
      if (signedIn) {
        onSuccess();
      }
    } catch (err) {
      setErrorMsg(formatAuthErrorAr(err));
    } finally {
      setLoadingProvider(null);
    }
  };

  const handleApple = async () => {
    soundFx.playTick();
    setErrorMsg(null);
    setLoadingProvider('apple');
    try {
      const signedIn = await signInWithApple();
      if (signedIn) {
        onSuccess();
      }
    } catch (err) {
      setErrorMsg(formatAuthErrorAr(err));
    } finally {
      setLoadingProvider(null);
    }
  };

  return (
    <div className="relative min-h-screen flex items-center justify-center bg-[#080A0F] text-[#F3EDE0] px-4 py-8 overflow-hidden">
      {/* Castle Backdrop */}
      <div className="absolute inset-0 pointer-events-none">
        <img
          src="/src/assets/images/castle_hero_backdrop_1797361350703.jpg"
          alt="بوابة قلعة الذئاب"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-center opacity-40"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#080A0F] via-[#080A0F]/80 to-[#080A0F]/55" />
      </div>

      {/* Login Panel */}
      <div className="relative z-10 w-full max-w-md fantasy-panel rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col items-center text-center space-y-4">
          <div className="w-20 h-20 rounded-2xl overflow-hidden border border-amber-500/40 bg-[#121722] flex items-center justify-center shadow-lg">
            <img
              src="/src/assets/images/card_back_crest_1797361351980.jpg"
              alt="شعار قلعة الذئاب"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>

          <div className="space-y-2">
            <div className="text-xs text-amber-400 font-semibold flex items-center justify-center gap-1.5">
              <Shield className="w-3.5 h-3.5" />
              <span>بوابة القلعة · تسجيل الدخول</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-display font-bold fantasy-gold-text">
              قلعة الذئاب
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed max-w-sm">
              سجّل دخولك لحفظ انتصاراتك في لوحة المتصدرين ومزامنة هويتك وسجل مبارياتك عبر أجهزتك.
            </p>
          </div>
        </div>

        <div className="fantasy-divider" />

        <div className="space-y-3">
          <button
            type="button"
            disabled={loadingProvider !== null}
            onClick={handleGoogle}
            className="w-full min-h-[48px] py-3 px-5 rounded-xl bg-[#F8F5EE] hover:bg-white text-[#14171F] font-bold text-sm flex items-center justify-center gap-3 border border-amber-200/60 transition-colors disabled:opacity-60 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <GoogleLogoIcon />
            <span>
              {loadingProvider === 'google' ? 'جاري الاتصال بحساب جوجل...' : 'المتابعة بواسطة جوجل'}
            </span>
          </button>

          <button
            type="button"
            disabled={loadingProvider !== null}
            onClick={handleApple}
            className="w-full min-h-[48px] py-3 px-5 rounded-xl bg-[#10141D] hover:bg-[#181E2B] text-[#F3EDE0] font-bold text-sm flex items-center justify-center gap-3 border border-amber-500/35 transition-colors disabled:opacity-60 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <AppleLogoIcon />
            <span>
              {loadingProvider === 'apple' ? 'جاري الاتصال بحساب أبل...' : 'المتابعة بواسطة أبل'}
            </span>
          </button>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 leading-relaxed text-center"
          >
            {errorMsg}
          </div>
        )}

        <div className="pt-1 flex items-center justify-center">
          <button
            type="button"
            disabled={loadingProvider !== null}
            onClick={() => {
              soundFx.playTick();
              onContinueAsGuest();
            }}
            className="min-h-[44px] px-4 py-2 text-xs font-semibold text-amber-300/90 hover:text-amber-200 inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-lg"
          >
            <span>{isModalOverlay ? 'العودة إلى اللعبة' : 'المتابعة كضيف'}</span>
            <ArrowRight className="w-3.5 h-3.5 rotate-180" />
          </button>
        </div>
      </div>
    </div>
  );
}
