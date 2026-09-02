import { useEffect, useRef, useState } from "react";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function shouldSkipAnimation(): boolean {
  if (typeof window === "undefined") return true;
  if (typeof window.matchMedia !== "function") return true;
  if (window.matchMedia(REDUCED_MOTION_QUERY).matches) return true;
  if (typeof IntersectionObserver === "undefined") return true;
  return false;
}

/**
 * Fires `revealed = true` when the ref'd element enters the viewport.
 * Resolves immediately under `prefers-reduced-motion: reduce` or when
 * IntersectionObserver is unavailable — callers never hide content for users
 * who prefer no motion.
 */
export function useReveal<T extends Element = HTMLElement>(
  options: { threshold?: number } = {}
) {
  const { threshold = 0.15 } = options;
  const ref = useRef<T>(null);
  // Synchronous check — if reduced motion or no IO, start revealed so the
  // element is never hidden on first paint for those users.
  const [revealed, setRevealed] = useState<boolean>(shouldSkipAnimation);

  useEffect(() => {
    if (revealed) return;
    const el = ref.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setRevealed(true);
          observer.disconnect();
        }
      },
      { threshold }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [threshold, revealed]);

  return [ref, revealed] as const;
}
