import {
  Link,
  type LinkProps,
  useCanGoBack,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";

export function usePageOrigin() {
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const from = useRouterState({ select: (state) => state.location.state.shipdeckBackLabel });
  return from && canGoBack ? { label: from, goBack: () => router.history.back() } : null;
}

export function PageBack({
  label,
  to,
  params,
  search,
}: Pick<LinkProps, "to" | "params" | "search"> & { label: string }) {
  const origin = usePageOrigin();
  const className =
    "min-h-11 justify-start rounded-full px-3 text-muted-foreground hover:text-foreground";

  if (origin) {
    return (
      <Button type="button" variant="ghost" className={className} onClick={origin.goBack}>
        <ArrowLeft aria-hidden="true" />
        返回{origin.label}
      </Button>
    );
  }

  return (
    <Link
      to={to}
      params={params}
      search={search}
      className={buttonVariants({ variant: "ghost", className })}
    >
      <ArrowLeft aria-hidden="true" />
      返回{label}
    </Link>
  );
}
