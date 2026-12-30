import { useState, type ComponentProps } from "react";
import { EyeIcon, EyeOffIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface PasswordInputProps extends Omit<ComponentProps<"input">, "type"> {
  leadingIcon?: React.ReactNode;
  inputSize?: "default" | "lg";
}

export function PasswordInput({
  className,
  leadingIcon,
  inputSize = "default",
  ...props
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative flex w-full items-center">
      {leadingIcon && (
        <span className="text-muted-foreground pointer-events-none absolute left-3 flex items-center [&_svg]:size-4">
          {leadingIcon}
        </span>
      )}
      <Input
        type={visible ? "text" : "password"}
        className={cn(
          inputSize === "lg" && "h-10 text-[13.5px] px-3.5",
          "pr-10",
          leadingIcon && "pl-9",
          className,
        )}
        {...props}
      />
      <button
        type="button"
        aria-label={visible ? "隐藏密码" : "显示密码"}
        onClick={() => setVisible((v) => !v)}
        className="text-muted-foreground hover:text-foreground hover:bg-accent/70 absolute right-1.5 flex size-7 items-center justify-center rounded-md transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring/35"
      >
        {visible ? (
          <EyeOffIcon className="size-4" />
        ) : (
          <EyeIcon className="size-4" />
        )}
      </button>
    </div>
  );
}