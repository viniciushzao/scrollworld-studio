import * as React from "react";
import { cn } from "@/lib/utils";

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          "flex h-9 w-full rounded-xl border border-black/[0.1] dark:border-white/15 bg-white dark:bg-black/60 px-3 py-1 text-sm text-[#1d1d1f] dark:text-[#e2e2e8] shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-[#86868b] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#2997ff] dark:focus-visible:ring-[#00f3ff] disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";

export { Input };
