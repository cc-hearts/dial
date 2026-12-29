export function BrandLogo({
  size = 40,
  radius,
  shadow = true,
}: {
  size?: number;
  radius?: number;
  shadow?: boolean;
}) {
  const r = radius ?? Math.round(size * 0.27);
  return (
    <div
      className="brand-gradient inline-flex shrink-0 items-center justify-center select-none"
      style={{
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: `${r}px`,
        boxShadow: shadow
          ? "0 4px 12px -3px rgba(91, 91, 240, 0.38), 0 1px 2px rgba(50, 40, 160, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.28)"
          : undefined,
      }}
      aria-hidden="true"
    >
      <svg width={size} height={size} viewBox="0 0 40 40" fill="none">
        <circle
          cx="20"
          cy="20"
          r="12.5"
          stroke="rgba(255,255,255,0.34)"
          strokeWidth="2.4"
        />
        <path
          d="M20 7.5 A12.5 12.5 0 1 1 8.2 14.5"
          stroke="#ffffff"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle cx="20" cy="20" r="5.2" stroke="#ffffff" strokeWidth="2.2" />
        <path
          d="M20 20 L25.6 14.4"
          stroke="#ffffff"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <circle cx="20" cy="20" r="1.6" fill="#ffffff" />
      </svg>
    </div>
  );
}
