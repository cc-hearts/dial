import type * as React from "react";

import { cn } from "@/lib/utils";

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex field-sizing-content min-h-16 w-full rounded-lg border border-input bg-[var(--input-bg)] px-3 py-2 text-[13px] text-foreground transition-colors duration-150 outline-none placeholder:text-muted-foreground/60 focus-visible:border-foreground/45 focus-visible:bg-card focus-visible:ring-[3px] focus-visible:ring-foreground/[0.07] disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
