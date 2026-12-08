import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { OpsNotifyOverlay } from "@/components/ops/ops-notify-overlay";
import { useRealtimePedidos } from "@/hooks/use-realtime-pedidos";
import { useOpsNotifications } from "@/hooks/use-ops-notifications";
import type { Me } from "@/lib/queries";

/** Shell + live invalidation for every authenticated role view. */
export function RoleLayout({ me, children }: { me: Me; children: ReactNode }) {
  useRealtimePedidos();
  useOpsNotifications(me.role);
  return (
    <AppShell me={me}>
      {children}
      <OpsNotifyOverlay />
    </AppShell>
  );
}
