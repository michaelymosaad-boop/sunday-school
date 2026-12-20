import { Component } from 'react';

// لو حصل خطأ في جزء من الشاشة، الجزء ده بس يتقفل ويظهر رسالة، والباقي يفضل شغال.
// من غير كده أي خطأ في الرسم بيخلي الصفحة كلها فاضية.
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError(error) {
    return { failed: true, message: String(error?.message || error || '') };
  }

  componentDidCatch(error, info) {
    console.error('ErrorBoundary:', error, info?.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;

    if (this.props.inline) {
      return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={this.props.onClose}>
          <div className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-5 text-center shadow-xl" onClick={(e) => e.stopPropagation()}>
            <p className="font-bold text-slate-800">حصلت مشكلة في عرض الصورة</p>
            <p className="text-sm text-slate-500">جرّب تقفل وتفتح تاني، أو اعمل تحديث للصفحة.</p>
            <button type="button" onClick={this.props.onClose} className="w-full rounded-xl bg-slate-100 py-2 font-semibold text-slate-700">
              إغلاق
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="grid min-h-[100dvh] place-items-center bg-slate-50 p-6 text-center" dir="rtl">
        <div className="space-y-3">
          <p className="text-lg font-bold text-slate-800">حصلت مشكلة في الصفحة</p>
          <p className="break-all text-xs text-slate-500" dir="ltr">{this.state.message}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-xl bg-slate-800 px-5 py-2 font-semibold text-white"
          >
            تحديث الصفحة
          </button>
        </div>
      </div>
    );
  }
}
