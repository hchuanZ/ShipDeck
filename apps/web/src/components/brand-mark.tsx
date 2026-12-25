import { Layers } from "lucide-react";

export function BrandMark({
  inverse = false,
  subtitle = false,
}: {
  inverse?: boolean;
  subtitle?: boolean;
}) {
  return (
    <div className="flex items-center gap-3">
      <span
        className={`grid size-9 shrink-0 place-items-center rounded-lg ${inverse ? "bg-white text-neutral-950" : "bg-primary text-primary-foreground"}`}
      >
        <Layers className="size-5" aria-hidden="true" />
      </span>
      <div className="leading-tight">
        <p className="text-base font-semibold tracking-tight">ShipDeck</p>
        {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">交付台</p>}
      </div>
    </div>
  );
}
