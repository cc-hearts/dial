import logoSrc from "@/assets/logo.png";

export function BrandLogo({
  size = 40,
  radius,
  shadow = true,
}: {
  size?: number;
  radius?: number;
  shadow?: boolean;
}) {
  const r = radius ?? Math.round(size * 0.224);
  return (
    <img
      src={logoSrc}
      alt="Dial"
      width={size}
      height={size}
      draggable={false}
      className="inline-block shrink-0 select-none"
      style={{
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: `${r}px`,
        boxShadow: shadow
          ? "0 6px 16px -4px rgba(15, 23, 42, 0.18), 0 1px 3px rgba(15, 23, 42, 0.1)"
          : undefined,
      }}
      aria-hidden="true"
    />
  );
}
