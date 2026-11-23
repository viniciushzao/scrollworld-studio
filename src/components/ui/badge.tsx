import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
  {
    variants: {
      variant: {
        default: "border-transparent bg-primary text-primary-foreground hover:bg-primary/80",
        secondary: "border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/80",
        destructive: "border-transparent bg-destructive text-destructive-foreground hover:bg-destructive/80",
        outline: "text-foreground",
        cyan: "border-[#0071e3]/25 bg-[#0071e3]/10 text-[#0077b6] dark:border-[#00f3ff]/35 dark:bg-[#00f3ff]/10 dark:text-[#00f3ff]",
        emerald: "border-emerald-600/25 bg-emerald-600/10 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300",
        purple: "border-purple-600/25 bg-purple-600/10 text-purple-700 dark:border-purple-500/30 dark:bg-purple-500/10 dark:text-purple-300",
        glass: "border-black/[0.08] bg-black/[0.04] text-[#1d1d1f] dark:border-white/10 dark:bg-white/5 dark:text-white backdrop-blur-md",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
