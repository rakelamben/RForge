import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap text-sm font-semibold cursor-pointer disabled:pointer-events-none disabled:opacity-50 outline-none focus-visible:ring-2 focus-visible:ring-forge-primary/50 focus-visible:ring-offset-2 focus-visible:ring-offset-surface motion-reduce:transition-none motion-reduce:active:translate-y-0",
  {
    variants: {
      variant: {
        forgePrimary: "btn-forge-primary font-bold",
        forgeSecondary: "btn-forge-secondary font-semibold",
        forgeTactical: "btn-forge-tactical font-semibold",
        ghost:
          "rounded-lg text-muted-ink hover:bg-subtle hover:text-ink transition-colors",
        outline:
          "rounded-lg border border-hairline bg-surface text-ink hover:bg-subtle transition-colors",
      },
      size: {
        default: "h-11 px-4 text-sm",
        sm: "h-9 px-3.5 text-xs",
        lg: "h-12 px-5 text-[15px]",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: {
      variant: "forgeSecondary",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { buttonVariants };
