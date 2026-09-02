import React from "react";
import i18n from "../i18n";

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  isChunkError: boolean;
}

function detectChunkError(error: Error): boolean {
  return (
    error?.name === "ChunkLoadError" ||
    Boolean(error?.message?.includes("Loading chunk")) ||
    Boolean(error?.message?.includes("Failed to fetch dynamically imported module"))
  );
}

export class ChunkErrorBoundary extends React.Component<Props, State> {
  private caughtError: Error | null = null;

  override state: State = { hasError: false, isChunkError: false };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      isChunkError: detectChunkError(error),
    };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo) {
    this.caughtError = error;
    // eslint-disable-next-line no-console
    console.error("ChunkErrorBoundary caught:", error, info.componentStack);
  }

  private t(key: string, fallback: string): string {
    try {
      const v = i18n.t(key);
      return v && v !== key ? v : fallback;
    } catch {
      return fallback;
    }
  }

  override render() {
    if (this.state.hasError) {
      if (!this.state.isChunkError && this.caughtError) {
        // Not a chunk error — re-throw so the outer ErrorBoundary handles it
        throw this.caughtError;
      }

      const label = this.t("chunkError.reload", "Page updated — tap to reload");

      return (
        <div className="min-h-screen flex items-center justify-center px-4">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="bg-violet-100 text-violet-700 rounded-full px-6 py-3 text-sm font-medium hover:bg-violet-200 transition-colors"
          >
            {label}
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
