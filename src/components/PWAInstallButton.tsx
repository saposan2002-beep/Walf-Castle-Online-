import React, { useState } from 'react';
import { Download, Smartphone, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg fantasy-inset border-amber-500/40 text-xs font-semibold text-amber-200 hover:border-amber-400 transition-colors whitespace-nowrap shrink-0 ${className}`}
      >
        <Download className="w-4 h-4 text-amber-400" />
        <span>تثبيت التطبيق</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg fantasy-inset border-amber-500/40 text-xs font-semibold text-amber-200 hover:border-amber-400 transition-colors whitespace-nowrap shrink-0 ${className}`}
        >
          <Smartphone className="w-4 h-4 text-amber-400" />
          <span>تثبيت على iPhone</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
            <div className="w-full max-w-sm rounded-2xl fantasy-panel p-6 space-y-4 text-right">
              <h3 className="text-lg font-display fantasy-gold-text">
                تثبيت قلعة الذئاب على جهازك
              </h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                1. اضغط على زر <strong>المشاركة (Share)</strong> في شريط سفاري السفلي.
                <br />
                2. مرّر للأسفل واختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2.5 px-4 fantasy-cta rounded-xl text-xs font-bold"
              >
                حسناً
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="bg-[#161B26] border-b border-amber-500/35 px-4 py-2 text-xs text-amber-200">
      <div className="max-w-7xl mx-auto flex items-center justify-center gap-2">
        <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
        <span>وضع عدم الاتصال — يمكنك الاستمرار في اللعب بدون إنترنت عبر الهاتف الواحد.</span>
      </div>
    </div>
  );
};
