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
    <div className={cn("flex h-3.5 items-center gap-2.5", className)}>
      <div className="grid flex-1 grid-cols-4 gap-1">
        {[1, 2, 3, 4].map((seg) => (
          <div
            key={seg}
            className={cn(
              "h-[3px] rounded-full transition-colors duration-200",
              strength.score >= seg
                ? strength.score <= 1
                  ? "bg-destructive"
                  : "bg-foreground/65"
                : "bg-foreground/10",
            )}
          />
        ))}
      </div>
      {showLabel && (
        <span className="flex h-full w-7 shrink-0 items-center justify-end text-[11px] leading-none text-muted-foreground">
          {password ? strength.label : ""}
        </span>
      )}
    </div>
  );
}
