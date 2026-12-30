import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

function Toaster({ theme = "system", ...props }: ToasterProps) {
  return (
    <Sonner
      theme={theme}
      className="toaster group app-no-drag"
      position="bottom-right"
      offset={20}
      duration={3200}
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      toastOptions={{
        classNames: {
          toast:
            "group toast !bg-popover !text-popover-foreground !border-border !rounded-xl !shadow-[0_12px_32px_-8px_rgba(0,0,0,0.16)] !text-xs !font-medium",
          description: "!text-muted-foreground",
          actionButton: "!bg-foreground !text-background",
          cancelButton: "!bg-muted !text-muted-foreground",
          success: "[&_[data-icon]]:!text-[var(--success)]",
          error: "[&_[data-icon]]:!text-destructive",
          warning: "[&_[data-icon]]:!text-[var(--warning)]",
        },
      }}
      {...props}
    />
  );
}

export { Toaster };
