import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'حدث خطأ غير متوقع.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0B0D12] text-[#F1EDE4] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#141923] border border-white/10 rounded-xl p-6 text-center space-y-4">
            <h2 className="text-2xl font-display text-amber-400">تعذّر إكمال العرض</h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              واجهت الجلسة خطأً تقنياً. يمكنك إعادة تحميل الصفحة لاستعادة التجربة.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 bg-amber-500 text-slate-950 font-semibold rounded-lg hover:bg-amber-400 transition-colors"
            >
              إعادة التحميل
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
