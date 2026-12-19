import React from 'react';

type Props = { children: React.ReactNode };
type State = { error: Error | null };

const RELOAD_KEY = 'agartalagrid_reload_attempted';

function isModuleLoadError(error: Error): boolean {
  const msg = error.message;
  return (
    msg.includes('Failed to fetch') ||
    msg.includes('dynamically imported') ||
    msg.includes('ChunkLoadError') ||
    msg.includes('Loading chunk') ||
    msg.includes('import()')
  );
}

export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  handleReload = () => {
    sessionStorage.setItem(RELOAD_KEY, '1');
    window.location.reload();
  };

  render() {
    if (this.state.error) {
      const moduleLoadError = isModuleLoadError(this.state.error);
      const alreadyReloaded = sessionStorage.getItem(RELOAD_KEY) === '1';

      if (moduleLoadError && !alreadyReloaded) {
        return (
          <div className="min-h-screen bg-[#FFF8F3] text-[#0F172A] flex flex-col items-center justify-center p-6 text-center">
            <div className="max-w-lg w-full bg-white border border-[#E2E8F0] rounded-xl p-6">
              <h1 className="text-lg font-semibold text-[#0F172A] mb-2">Map failed to load</h1>
              <p className="text-sm text-[#475569] mb-4">
                A required script could not be fetched. This can happen after a
                deployment when a cached page references an outdated asset.
              </p>
              <button
                onClick={this.handleReload}
                className="px-4 py-2 rounded-lg bg-[#F97316] text-white text-sm font-medium hover:bg-[#EA580C]"
              >
                Reload page
              </button>
              <details className="mt-4 text-left">
                <summary className="text-xs font-medium text-[#64748B] cursor-pointer mt-2">
                  Show details
                </summary>
                <pre className="text-xs text-[#9A3412] whitespace-pre-wrap break-words mt-2">
                  {this.state.error.message}
                </pre>
              </details>
            </div>
          </div>
        );
      }

      // Clear the reload flag for non-module errors so a future reload is possible
      sessionStorage.removeItem(RELOAD_KEY);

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
