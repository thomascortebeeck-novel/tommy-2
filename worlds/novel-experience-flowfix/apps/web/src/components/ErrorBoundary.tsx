import React from "react";
import i18n from "../i18n";

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Top-level error boundary. Defense-in-depth against the blank-page class of
 * failures: any throw during render or provider init (e.g. a bad Firebase
 * config) is caught here and degrades to a minimal fallback instead of leaving
 * #root empty and React unmounted.
 *
 * Class component because getDerivedStateFromError / componentDidCatch have no
 * hook equivalent. It cannot use useTranslation, so it reads the i18n singleton
 * directly and falls back to English literals if translation itself throws.
 */
export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  override state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo) {
    // eslint-disable-next-line no-console
    console.error("Uncaught error rendering the app:", error, info.componentStack);
  }

  private translate(key: string, fallback: string): string {
    try {
      const value = i18n.t(key);
      return value && value !== key ? value : fallback;
    } catch {
      return fallback;
    }
  }

  override render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const title = this.translate("errorBoundary.title", "Something went wrong");
    const body = this.translate(
      "errorBoundary.body",
      "An unexpected error occurred. Please reload the page to continue."
    );
    const reload = this.translate("errorBoundary.reload", "Reload page");

    return (
      <div className="min-h-screen flex items-center justify-center bg-cream px-4">
        <div className="max-w-md w-full text-center">
          <h1 className="text-2xl font-semibold text-ink mb-3">{title}</h1>
          <p className="text-ink-soft mb-6">{body}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-5 py-2.5 rounded-novel bg-ink text-cream text-sm font-medium hover:opacity-90 transition-opacity"
          >
            {reload}
          </button>
        </div>
      </div>
    );
  }
}
