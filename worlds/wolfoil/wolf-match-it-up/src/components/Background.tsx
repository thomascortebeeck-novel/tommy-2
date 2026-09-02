import type { ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

export function Background({ children }: Props) {
  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-wolf-primary">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_-10%,rgba(0,183,255,0.30),transparent_55%)]" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-wolf-cyan via-wolf-secondary to-wolf-teal" />
      <div className="pointer-events-none absolute -left-32 top-40 h-96 w-96 rounded-full bg-wolf-secondary/20 blur-3xl" />
      <div className="pointer-events-none absolute -right-32 bottom-0 h-96 w-96 rounded-full bg-wolf-teal/15 blur-3xl" />
      <div className="relative mx-auto flex h-full w-full max-w-md flex-col md:max-w-xl">
        {children}
      </div>
    </div>
  );
}
