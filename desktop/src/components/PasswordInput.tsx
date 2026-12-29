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
    <div className={cn("relative flex w-full items-center", className)}>
      {leadingIcon && (
        <span className="text-muted-foreground pointer-events-none absolute left-3 flex items-center [&_svg]:size-4">
          {leadingIcon}
        </span>
      )}
      <Input
        type={visible ? "text" : "password"}
        className={cn(
          "pr-9",
          inputSize === "lg" && "h-10 text-[13.5px] px-3.5",
          leadingIcon && "pl-9",
        )}
        {...props}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label={visible ? "隐藏密码" : "显示密码"}
        onClick={() => setVisible((v) => !v)}
        className="text-muted-foreground hover:text-foreground absolute right-2.5 flex items-center justify-center rounded-sm p-0.5 transition-colors cursor-pointer focus:outline-none"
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
