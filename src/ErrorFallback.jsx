import React from 'react';

class ErrorFallback extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('Error caught by Error Boundary:', error, errorInfo);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex h-[100dvh] flex-col items-center justify-center gap-4 p-6 text-center">
        <h1 className="text-2xl font-semibold">Something broke on our end</h1>
        <p>It's not you. Reload to pick up where you left off.</p>
        {import.meta.env.DEV && (
          <p className="max-w-md text-sm text-red-700">{this.state.error.toString()}</p>
        )}
        <button
          onClick={() => window.location.reload()}
          className="min-h-11 rounded-lg bg-neutral-900 px-6 font-semibold text-white"
        >
          Reload
        </button>
      </div>
    );
  }
}

export default ErrorFallback;
