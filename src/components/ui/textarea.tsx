import * as React from "react";
import { cn } from "@/lib/utils";

const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.ComponentProps<"textarea">
>(({ className, ...props }, ref) => {
  return (
    <textarea
      className={cn(
        "flex min-h-[60px] w-full rounded-xl border border-black/[0.1] dark:border-white/15 bg-white dark:bg-black/60 px-3 py-2 text-sm text-[#1d1d1f] dark:text-[#e2e2e8] shadow-sm placeholder:text-[#86868b] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#2997ff] dark:focus-visible:ring-[#00f3ff] disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      ref={ref}
      {...props}
    />
  );
});
Textarea.displayName = "Textarea";

export { Textarea };
