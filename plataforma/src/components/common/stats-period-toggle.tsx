import { Button } from "@/components/ui/button";
import { STATS_PERIOD_LABEL, type StatsPeriod } from "@/lib/stats";
import { cn } from "@/lib/utils";

const ORDER: StatsPeriod[] = ["7d", "14d", "4w", "3m"];

export function StatsPeriodToggle({
  value,
  onChange,
  className,
}: {
  value: StatsPeriod;
  onChange: (p: StatsPeriod) => void;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap gap-1", className)}>
      {ORDER.map((p) => (
        <Button
          key={p}
          type="button"
          size="sm"
          variant={value === p ? "default" : "outline"}
          onClick={() => onChange(p)}
        >
          {STATS_PERIOD_LABEL[p]}
        </Button>
      ))}
    </div>
  );
}
