import React from 'react';

type Props = { children: React.ReactNode };
type State = { error: Error | null };

export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen bg-[#FFF8F3] text-[#0F172A] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[#E2E8F0] rounded-xl p-5">
            <h1 className="text-lg font-semibold text-[#0F172A] mb-2">Something went wrong</h1>
            <p className="text-sm text-[#475569] mb-3">The app hit an unexpected error.</p>
            <pre className="text-xs text-[#9A3412] whitespace-pre-wrap break-words">{this.state.error.message}</pre>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
