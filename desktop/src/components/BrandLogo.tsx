import logoDarkSrc from "@/assets/logo-dark.png";
import logoLightSrc from "@/assets/logo.png";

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
    <span
      className={`relative inline-block shrink-0 overflow-hidden select-none${
        shadow
          ? " shadow-[0_6px_16px_-4px_rgba(15,23,42,0.18),0_1px_3px_rgba(15,23,42,0.1)] dark:shadow-[0_8px_20px_-4px_rgba(0,0,0,0.55),0_1px_3px_rgba(0,0,0,0.35)]"
          : ""
      }`}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: `${r}px`,
      }}
      aria-hidden="true"
    >
      <img
        src={logoLightSrc}
        alt="Dial"
        width={size}
        height={size}
        draggable={false}
        className="absolute inset-0 size-full object-cover opacity-100 transition-opacity duration-200 dark:opacity-0"
      />
      <img
        src={logoDarkSrc}
        alt="Dial"
        width={size}
        height={size}
        draggable={false}
        className="absolute inset-0 size-full object-cover opacity-0 transition-opacity duration-200 dark:opacity-100"
      />
    </span>
  );
}
