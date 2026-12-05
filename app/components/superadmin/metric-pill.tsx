import type { LucideIcon } from "lucide-react";
import { cn } from "~/lib/utils";

interface MetricPillProps {
  className?: string;
  hint?: string;
  icon?: LucideIcon;
  label: string;
  value: string | number;
}

/**
 * Enterprise metric card (hairline border, quiet hierarchy).
 * Kept as MetricPill export name for existing imports.
 */
export function MetricPill({
  label,
  value,
  hint,
  icon: Icon,
  className,
}: MetricPillProps) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-background p-4",
        className
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="font-medium text-muted-foreground text-xs tracking-wide">
          {label}
        </p>
        {Icon ? (
          <Icon aria-hidden className="h-4 w-4 text-muted-foreground/80" />
        ) : null}
      </div>
      <div className="flex items-end justify-between gap-2">
        <p className="font-semibold text-2xl tabular-nums tracking-tight">
          {value}
        </p>
        {hint ? (
          <span className="pb-0.5 text-muted-foreground text-xs">{hint}</span>
        ) : null}
      </div>
    </div>
  );
}
