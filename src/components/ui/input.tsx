import * as React from "react";
import { cn } from "@/lib/utils";

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        "flex h-11 w-full rounded-md border border-border-default bg-surface px-3 py-2 text-base text-text-primary placeholder:text-text-muted transition-colors focus:border-brand-accent focus:outline-none focus:ring-2 focus:ring-brand-accent/35 disabled:cursor-not-allowed disabled:bg-subtle disabled:opacity-60 sm:h-9 sm:py-1.5 sm:text-sm",
        className
      )}
      {...props}
    />
  )
);
Input.displayName = "Input";
