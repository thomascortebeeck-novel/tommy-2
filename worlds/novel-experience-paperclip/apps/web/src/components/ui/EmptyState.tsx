import React from "react";

interface EmptyStateProps {
  title: string;
  body?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  "data-testid"?: string;
}

/**
 * Mystery-styled empty state. A branded gradient-icon orb + title + optional
 * body + optional action CTA. Drop-in for list/grid views with no data yet.
 */
export function EmptyState({ title, body, icon, action, "data-testid": testId }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center gap-5 py-20 text-center" data-testid={testId}>
      <div
        className="w-16 h-16 rounded-novel-lg bg-novel-01 flex items-center justify-center shadow-novel"
        aria-hidden="true"
      >
        {icon ?? (
          <span className="font-display font-extrabold text-white text-2xl select-none">?</span>
        )}
      </div>
      <div className="space-y-1.5 max-w-xs">
        <p className="font-display font-bold text-ink text-lg">{title}</p>
        {body && <p className="font-sans text-ink-soft text-sm">{body}</p>}
      </div>
      {action}
    </div>
  );
}
