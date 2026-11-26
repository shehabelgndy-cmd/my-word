import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'حدث خطأ غير متوقع.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#FAF8F5] px-6 text-center" dir="rtl">
          <div className="max-w-md space-y-4">
            <h1 className="font-poetic text-2xl text-[#1F1A17]">تعذر تحميل الصفحة</h1>
            <p className="text-sm text-[#6E655F] leading-relaxed">
              حدث خلل مؤقت أثناء الاتصال بالبيانات. يمكنك إعادة المحاولة الآن.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-6 py-2.5 text-sm bg-[#1F1A17] text-[#FAF8F5] hover:bg-[#3A312B] transition-colors cursor-pointer"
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
