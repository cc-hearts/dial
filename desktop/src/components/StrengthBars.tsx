import { cn } from "@/lib/utils";
import { evaluatePasswordStrength } from "@/lib/strength";

export function StrengthBars({
  password,
  mediumMinLength = 12,
  showLabel = true,
  className,
}: {
  password: string;
  mediumMinLength?: number;
  showLabel?: boolean;
  className?: string;
}) {
  const strength = evaluatePasswordStrength(password, mediumMinLength);
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div className="grid flex-1 grid-cols-4 gap-1.5">
        {[1, 2, 3, 4].map((seg) => (
          <div
            key={seg}
            className="h-1 rounded-full bg-muted transition-colors duration-200"
            style={{
              backgroundColor:
                strength.score >= seg ? strength.color : undefined,
            }}
          />
        ))}
      </div>
      {showLabel && (
        <span
          className="w-8 text-right text-[11px] font-medium leading-none"
          style={{
            color: password ? strength.color : "var(--muted-foreground)",
          }}
        >
          {password ? strength.label : ""}
        </span>
      )}
    </div>
  );
}
