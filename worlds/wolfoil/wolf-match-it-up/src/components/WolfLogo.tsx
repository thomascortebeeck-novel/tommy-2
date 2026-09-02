interface Props {
  className?: string;
}

// The source PNG is the navy-fill Wolf Lubricants vector logo on a transparent
// background. We invert it to white via an inline CSS filter so it reads on
// the dark navy app background without depending on Tailwind's arbitrary-value
// compilation. The `?v=2` query string also busts any stale PWA service-worker
// cache from the previous WebP version.
export function WolfLogo({ className = '' }: Props) {
  return (
    <img
      src="/wolf-logo.png?v=2"
      alt="Wolf Lubricants"
      className={`select-none ${className}`}
      style={{ filter: 'brightness(0) invert(1)' }}
      draggable={false}
    />
  );
}
