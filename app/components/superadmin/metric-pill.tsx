import type { LucideIcon } from "lucide-react";
import { Badge } from "~/components/ui/badge";
import { cn } from "~/lib/utils";

interface MetricPillProps {
  className?: string;
  hint?: string;
  icon?: LucideIcon;
  label: string;
  value: string | number;
}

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
        "flex min-w-[9.5rem] flex-col gap-1 rounded-full border border-border/80 bg-muted/40 px-4 py-3",
        className
      )}
    >
      <div className="flex items-center gap-2 text-muted-foreground text-xs uppercase tracking-wide">
        {Icon ? <Icon aria-hidden className="h-3.5 w-3.5" /> : null}
        <span>{label}</span>
      </div>
      <div className="flex items-baseline gap-2">
        <span className="font-semibold text-2xl tabular-nums tracking-tight">
          {value}
        </span>
        {hint ? (
          <Badge className="font-normal" variant="secondary">
            {hint}
          </Badge>
        ) : null}
      </div>
    </div>
  );
}
