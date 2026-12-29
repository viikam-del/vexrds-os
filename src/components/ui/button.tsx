import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-[background-color,border-color,color,transform] duration-100 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
  {
    variants: {
      variant: {
        primary:
          "bg-brand-primary text-white hover:bg-slate-800 dark:hover:bg-blue-500 shadow-xs",
        accent:
          "bg-brand-accent text-white hover:bg-blue-700 shadow-xs",
        secondary:
          "bg-surface text-text-primary border border-border-default hover:bg-subtle",
        ghost:
          "text-text-secondary hover:bg-subtle hover:text-text-primary",
        danger:
          "bg-red-600 text-white hover:bg-red-700 shadow-xs",
      },
      size: {
        sm: "h-11 px-3 text-xs sm:h-8",
        md: "h-11 px-3.5 text-sm sm:h-9",
        lg: "h-11 px-5 text-sm",
        icon: "h-11 w-11 sm:h-9 sm:w-9",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  )
);
Button.displayName = "Button";
