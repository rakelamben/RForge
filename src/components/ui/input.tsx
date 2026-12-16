import * as React from "react";
import { cn } from "@/lib/utils";

export function Input({
  className,
  type,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "flex h-[38px] w-full rounded-[8px] border border-hairline bg-input-bg px-3 text-[13px] text-ink placeholder:text-muted-ink/75 outline-none transition-colors motion-reduce:transition-none focus:border-forge-obsidian dark:focus:border-ink focus:bg-surface disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    />
  );
}
