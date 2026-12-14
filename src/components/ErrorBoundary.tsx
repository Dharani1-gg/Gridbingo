import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Something unexpected happened.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FFFBF2] flex items-center justify-center p-6">
          <div className="arcade-card rounded-2xl max-w-md w-full p-6 text-center space-y-4">
            <h1 className="font-pixel text-2xl font-bold text-[#1C1917]">Oops — Grid Glitch!</h1>
            <p className="text-sm text-stone-600 break-words">
              {this.state.message.startsWith('{')
                ? 'A database permission or network check stopped this action. Please refresh and sign in again.'
                : this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="arcade-btn bg-[#FF5A5F] text-white font-semibold px-5 py-2.5 rounded-xl text-sm cursor-pointer"
            >
              Reload GRIDBINGO
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
