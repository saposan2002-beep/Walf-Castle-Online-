import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, ExternalLink, RefreshCw, Server, Shield } from 'lucide-react';
import {
  checkNativeAuthServerHealth,
  checkPendingNativeGoogleSignIn,
  completePendingApkRedirectHandoff,
  formatAuthErrorAr,
  getNativeAuthBridgeUrl,
  getPendingNativeAuthSession,
  launchExternalSystemBrowser,
  signInWithApple,
  signInWithGoogle,
  signInWithGoogleForApkHandoff,
  startNativeAuthReturnWatch,
  type ApkHandoffResult,
} from '../lib/firebase';
import {
  getApiBaseUrl,
  isNativeAndroidApp,
  setSavedCustomServerUrl,
} from '../lib/serverUrl';
import { soundFx } from '../lib/sound';

const WOLF_EMBLEM_SRC = '/src/assets/images/faction_werewolf_1797361350199.jpg';

interface AuthScreenProps {
  onSuccess: () => void;
  onContinueAsGuest: () => void;
  isModalOverlay?: boolean;
  externalError?: string | null;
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

export function ApkAuthBridge({ onCancel }: { onCancel: () => void }) {
  const [loading, setLoading] = useState(false);
  const [handoffIntentUrl, setHandoffIntentUrl] = useState<string | null>(null);
  const [handoffDeepLink, setHandoffDeepLink] = useState<string | null>(null);
  const [serverSynced, setServerSynced] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const searchParams = new URLSearchParams(window.location.search);
  const sessionId = searchParams.get('session');

  const applyHandoffResult = useCallback((tokens: ApkHandoffResult) => {
    setServerSynced(tokens.serverSynced);
    const params =
      tokens.serverSynced && tokens.sessionId
        ? new URLSearchParams({
            provider: 'google',
            session: tokens.sessionId,
          })
        : new URLSearchParams({
            provider: 'google',
            idToken: tokens.idToken,
            accessToken: tokens.accessToken,
          });
    const deepLink = `com.wolfcastle.game://auth?${params.toString()}`;
    const intentUrl = `intent://auth?${params.toString()}#Intent;scheme=com.wolfcastle.game;package=com.wolfcastle.game;end`;
    setHandoffIntentUrl(intentUrl);
    setHandoffDeepLink(deepLink);
    if (tokens.serverSynced && tokens.sessionId) {
      // Trigger a server-side HTTP 302 redirect to com.wolfcastle.game://auth?...
      // (far less likely to be blocked by Chrome Custom Tabs than raw JS intent://)
      window.location.replace(`/api/apk-auth/return?session=${encodeURIComponent(tokens.sessionId)}`);
    } else {
      window.location.href = intentUrl;
    }
  }, []);

  useEffect(() => {
    let active = true;
    void completePendingApkRedirectHandoff(sessionId)
      .then((tokens) => {
        if (active && tokens) {
          applyHandoffResult(tokens);
        }
      })
      .catch((err) => {
        if (active) {
          setErrorMsg(formatAuthErrorAr(err));
        }
      });
    return () => {
      active = false;
    };
  }, [sessionId, applyHandoffResult]);

  const handleBridgeSignIn = async () => {
    setErrorMsg(null);
    setLoading(true);
    try {
      const outcome = await signInWithGoogleForApkHandoff(sessionId);
      if (outcome === 'redirecting') {
        return;
      }
      if (!outcome) {
        setErrorMsg('تعذر استخراج بيانات الجلسة من حساب جوجل. حاول مرة أخرى.');
        return;
      }
      applyHandoffResult(outcome);
    } catch (err) {
      setErrorMsg(formatAuthErrorAr(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-[100dvh] flex items-center justify-center bg-[#080A0F] text-[#F3EDE0] px-4 py-6 overflow-hidden">
      <div className="relative z-10 w-full max-w-md fantasy-panel rounded-2xl p-6 sm:p-8 space-y-5 text-center">
        <div className="flex flex-col items-center space-y-3">
          <div className="w-16 h-16 rounded-2xl overflow-hidden border border-amber-500/45 bg-[#121722] shadow-lg">
            <img
              src={WOLF_EMBLEM_SRC}
              alt="شعار قلعة الذئاب"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-top"
            />
          </div>
          <h1 className="text-2xl font-display font-bold fantasy-gold-text">
            ربط الحساب بتطبيق قلعة الذئاب
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            أكمل تسجيل الدخول عبر جوجل في المتصفح ليتم تفعيل حسابك تلقائياً داخل تطبيق الأندرويد.
          </p>
        </div>

        <div className="fantasy-divider" />

        {!handoffIntentUrl ? (
          <button
            type="button"
            disabled={loading}
            onClick={handleBridgeSignIn}
            className="w-full min-h-[48px] py-3 px-6 rounded-xl fantasy-btn-ivory font-bold text-sm flex items-center justify-center gap-3 disabled:opacity-60 whitespace-nowrap"
          >
            <GoogleLogoIcon />
            <span>{loading ? 'جاري تسجيل الدخول...' : 'المتابعة بواسطة جوجل'}</span>
          </button>
        ) : (
          <div className="space-y-3">
            <div className="p-3.5 rounded-xl bg-emerald-950/50 border border-emerald-500/35 text-xs text-emerald-200 flex items-center justify-center gap-2 leading-relaxed">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                {serverSynced
                  ? 'تم توثيق حسابك بنجاح! اضغط للعودة أو ارجع إلى تطبيق قلعة الذئاب وسيتم الدخول تلقائياً.'
                  : 'تم توثيق حسابك بنجاح! اضغط الزر أدناه للعودة إلى تطبيق قلعة الذئاب.'}
              </span>
            </div>
            <a
              href={handoffIntentUrl}
              className="w-full min-h-[48px] py-3 px-6 rounded-xl fantasy-cta font-bold text-sm flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <ExternalLink className="w-4 h-4" />
              <span>العودة إلى تطبيق قلعة الذئاب</span>
            </a>
            {handoffDeepLink && (
              <a
                href={handoffDeepLink}
                className="w-full min-h-[42px] py-2 px-5 rounded-xl fantasy-btn-obsidian font-semibold text-xs flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <span>رابط عودة بديل للتطبيق</span>
              </a>
            )}
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 leading-relaxed"
          >
            {errorMsg}
          </div>
        )}

        <button
          type="button"
          onClick={onCancel}
          className="px-5 py-2 rounded-xl fantasy-btn-obsidian text-xs font-semibold"
        >
          متابعة اللعب عبر المتصفح بدلاً من ذلك
        </button>
      </div>
    </div>
  );
}

export function AuthScreen({
  onSuccess,
  onContinueAsGuest,
  isModalOverlay = false,
  externalError = null,
}: AuthScreenProps) {
  const isNative = isNativeAndroidApp();
  const [loadingProvider, setLoadingProvider] = useState<'google' | 'apple' | null>(null);
  const [waitingNativeBrowser, setWaitingNativeBrowser] = useState<boolean>(
    () => isNative && Boolean(getPendingNativeAuthSession()),
  );
  const [checkingNative, setCheckingNative] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [serverHealth, setServerHealth] = useState<{
    checked: boolean;
    reachable: boolean;
    apkAuthSupported: boolean;
    serverOrigin: string;
  }>({
    checked: !isNative,
    reachable: true,
    apkAuthSupported: true,
    serverOrigin: getApiBaseUrl(),
  });
  const [showServerEditor, setShowServerEditor] = useState(false);
  const [serverUrlInput, setServerUrlInput] = useState(() => getApiBaseUrl());

  const runHealthCheck = useCallback(async () => {
    if (!isNative) return;
    const result = await checkNativeAuthServerHealth();
    setServerHealth({
      checked: true,
      reachable: result.reachable,
      apkAuthSupported: result.apkAuthSupported,
      serverOrigin: result.serverOrigin,
    });
    if (!result.reachable) {
      setShowServerEditor(true);
    }
  }, [isNative]);

  useEffect(() => {
    if (!isNative) return;
    void runHealthCheck();
  }, [isNative, runHealthCheck]);

  const displayedError = errorMsg ?? externalError;

  const handleGoogle = async () => {
    soundFx.playTick();
    setErrorMsg(null);
    if (isNative && serverHealth.checked && !serverHealth.reachable) {
      setShowServerEditor(true);
      setErrorMsg(
        'تعذر الوصول إلى خادم التطبيق المحدد. أدخل رابط الخادم المنشور أدناه ثم أعد المحاولة.',
      );
      return;
    }
    setLoadingProvider('google');
    try {
      const signedIn = await signInWithGoogle();
      if (signedIn) {
        onSuccess();
      } else if (isNative) {
        setWaitingNativeBrowser(true);
      }
    } catch (err) {
      setErrorMsg(formatAuthErrorAr(err));
    } finally {
      setLoadingProvider(null);
    }
  };

  const handleManualCheckNativeAuth = async () => {
    soundFx.playTick();
    setErrorMsg(null);
    setCheckingNative(true);
    try {
      const status = await checkPendingNativeGoogleSignIn();
      if (status === 'signed_in') {
        setWaitingNativeBrowser(false);
        onSuccess();
      } else {
        setErrorMsg('لم يكتمل تسجيل الدخول في المتصفح بعد. أكمله في Chrome ثم ارجع هنا.');
      }
    } catch (err) {
      setErrorMsg(formatAuthErrorAr(err));
    } finally {
      setCheckingNative(false);
    }
  };

  const handleReopenNativeBrowser = () => {
    const existing = getPendingNativeAuthSession();
    if (!existing) {
      void handleGoogle();
      return;
    }
    soundFx.playTick();
    startNativeAuthReturnWatch(existing);
    void launchExternalSystemBrowser(getNativeAuthBridgeUrl(existing));
  };

  const handleSaveServerUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    soundFx.playTick();
    setErrorMsg(null);
    const saved = setSavedCustomServerUrl(serverUrlInput);
    setServerUrlInput(saved || getApiBaseUrl());
    const result = await checkNativeAuthServerHealth();
    setServerHealth({
      checked: true,
      reachable: result.reachable,
      apkAuthSupported: result.apkAuthSupported,
      serverOrigin: result.serverOrigin,
    });
    if (result.reachable) {
      setShowServerEditor(false);
    } else {
      setErrorMsg('لم يستجب الخادم على هذا الرابط. تأكد من الرابط الكامل بصيغة https://...');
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
    <div className="relative min-h-[100dvh] flex items-center justify-center bg-[#080A0F] text-[#F3EDE0] px-4 py-6 overflow-hidden">
      {/* Wolf Backdrop */}
      <div className="absolute inset-0 pointer-events-none">
        <img
          src={WOLF_EMBLEM_SRC}
          alt="فريق الذئاب"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-top opacity-30"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#080A0F] via-[#080A0F]/85 to-[#080A0F]/60" />
      </div>

      {/* Login Panel */}
      <div className="relative z-10 w-full max-w-md fantasy-panel rounded-2xl p-5 sm:p-8 space-y-5">
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-20 h-20 rounded-2xl overflow-hidden border border-amber-500/45 bg-[#121722] flex items-center justify-center shadow-lg">
            <img
              src={WOLF_EMBLEM_SRC}
              alt="شعار قلعة الذئاب"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-top"
            />
          </div>

          <div className="space-y-1.5">
            <div className="text-xs text-amber-400 font-semibold flex items-center justify-center gap-1.5">
              <Shield className="w-3.5 h-3.5" />
              <span>بوابة القلعة · تسجيل الدخول</span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-display font-bold fantasy-gold-text">
              قلعة الذئاب
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed max-w-sm">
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
            className="w-full min-h-[48px] py-3 px-6 rounded-xl fantasy-btn-ivory font-bold text-sm flex items-center justify-center gap-3 disabled:opacity-60 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <GoogleLogoIcon />
            <span>
              {loadingProvider === 'google' ? 'جاري فتح المتصفح...' : 'المتابعة بواسطة جوجل'}
            </span>
          </button>

          {waitingNativeBrowser && isNative && (
            <div className="p-3.5 rounded-xl bg-amber-950/40 border border-amber-500/35 space-y-2.5 text-center">
              <p className="text-xs text-amber-100 leading-relaxed">
                أكمل تسجيل الدخول بحساب جوجل في متصفح Chrome، ثم ارجع إلى التطبيق ليتم الدخول تلقائياً.
              </p>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={checkingNative}
                  onClick={handleManualCheckNativeAuth}
                  className="w-full min-h-[42px] py-2 px-5 rounded-xl fantasy-cta font-bold text-xs inline-flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingNative ? 'animate-spin' : ''}`} />
                  <span>{checkingNative ? 'جاري التحقق...' : 'التحقق من إتمام الدخول'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleReopenNativeBrowser}
                  className="w-full min-h-[38px] py-2 px-5 rounded-xl fantasy-btn-obsidian font-semibold text-xs inline-flex items-center justify-center gap-2"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-amber-300" />
                  <span>إعادة فتح صفحة الدخول في المتصفح</span>
                </button>
              </div>
            </div>
          )}

          {isNative && showServerEditor && (
            <form
              onSubmit={handleSaveServerUrl}
              className="p-3.5 rounded-xl fantasy-inset border-amber-500/30 space-y-2.5 text-right"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-amber-300 flex items-center gap-1.5">
                  <Server className="w-3.5 h-3.5" />
                  <span>خادم تسجيل الدخول والغرف</span>
                </span>
                <span className={serverHealth.reachable ? 'text-emerald-400' : 'text-rose-400'}>
                  {serverHealth.reachable ? 'متصل' : 'غير متصل'}
                </span>
              </div>
              <input
                type="url"
                dir="ltr"
                value={serverUrlInput}
                onChange={(e) => setServerUrlInput(e.target.value)}
                placeholder="https://your-server-url"
                className="w-full bg-[#080A0F] border border-amber-500/25 rounded-lg px-3 py-2 text-xs text-[#F1EDE4] focus:outline-none focus:border-amber-400"
              />
              <button
                type="submit"
                className="w-full py-2 px-5 fantasy-cta font-bold rounded-xl text-xs"
              >
                حفظ رابط الخادم والتحقق
              </button>
            </form>
          )}

          <button
            type="button"
            disabled={loadingProvider !== null}
            onClick={handleApple}
            className="w-full min-h-[48px] py-3 px-6 rounded-xl fantasy-btn-obsidian font-bold text-sm flex items-center justify-center gap-3 disabled:opacity-60 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <AppleLogoIcon />
            <span>
              {loadingProvider === 'apple' ? 'جاري الاتصال بحساب أبل...' : 'المتابعة بواسطة أبل'}
            </span>
          </button>
        </div>

        {displayedError && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 leading-relaxed text-center"
          >
            {displayedError}
          </div>
        )}

        <div className="pt-1 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            disabled={loadingProvider !== null}
            onClick={() => {
              soundFx.playTick();
              onContinueAsGuest();
            }}
            className="min-h-[44px] px-6 py-2 rounded-xl fantasy-btn-obsidian text-xs font-bold inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <span>{isModalOverlay ? 'العودة إلى اللعبة' : 'المتابعة كضيف'}</span>
            <ArrowRight className="w-3.5 h-3.5 rotate-180" />
          </button>

          {isNative && (
            <button
              type="button"
              onClick={() => setShowServerEditor((v) => !v)}
              className="min-h-[44px] px-4 py-2 rounded-xl fantasy-btn-obsidian fantasy-btn-compact text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Server className="w-3.5 h-3.5 text-amber-300" />
              <span>عنوان الخادم</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
