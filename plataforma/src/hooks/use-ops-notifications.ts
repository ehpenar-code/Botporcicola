import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { isDemoMode } from "@/lib/demo-mode";
import { notifyOps, unlockNotifySound } from "@/lib/ops-notifications";
import type { AppRole, Pedido, PedidoStatus } from "@/lib/pedidos";
import { listDemoPedidos } from "@/lib/demo-store";

type Snapshot = { status: PedidoStatus; codigo: string; cliente: string | null; novedades: string | null };

function toSnap(p: Pick<Pedido, "status" | "codigo" | "cliente_nombre" | "novedades_carnicero">): Snapshot {
  return {
    status: p.status,
    codigo: p.codigo,
    cliente: p.cliente_nombre,
    novedades: p.novedades_carnicero,
  };
}

/**
 * Notificaciones con sonido según el rol y el cambio de estado del pedido.
 * Usa Realtime en producción y polling en demo.
 */
export function useOpsNotifications(role: AppRole | null) {
  const queryClient = useQueryClient();
  const prev = useRef<Map<string, Snapshot>>(new Map());
  const ready = useRef(false);

  useEffect(() => {
    void (async () => {
      if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "default") {
        try {
          await Notification.requestPermission();
        } catch {
          /* ignore */
        }
      }
    })();
    const unlock = () => unlockNotifySound();
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  useEffect(() => {
    const handleChange = (id: string, from: Snapshot | undefined, to: Snapshot) => {
      if (!ready.current) {
        prev.current.set(id, to);
        return;
      }
      const fromStatus = from?.status ?? null;
      if (fromStatus === to.status) {
        prev.current.set(id, to);
        return;
      }
      void notifyOps(role, {
        codigo: to.codigo,
        cliente: to.cliente,
        fromStatus,
        toStatus: to.status,
        novedades: to.novedades,
      });
      prev.current.set(id, to);
      void queryClient.invalidateQueries({ queryKey: ["pedidos"] });
      void queryClient.invalidateQueries({ queryKey: ["pedido"] });
    };

    if (isDemoMode()) {
      const seed = () => {
        for (const p of listDemoPedidos("all")) prev.current.set(p.id, toSnap(p));
        ready.current = true;
      };
      seed();
      const id = setInterval(() => {
        const seen = new Set<string>();
        for (const p of listDemoPedidos("all")) {
          seen.add(p.id);
          const before = prev.current.get(p.id);
          const snap = toSnap(p);
          if (!before || before.status !== snap.status) handleChange(p.id, before, snap);
          else prev.current.set(p.id, snap);
        }
      }, 5_000);
      return () => clearInterval(id);
    }

    ready.current = true;
    const channel = supabase
      .channel(`ops-notify-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "pedidos" },
        (payload) => {
          const neu = payload.new as Pedido | null;
          if (!neu?.id) return;
          const old = payload.old as Partial<Pedido> | null;
          const fromSnap =
            old && old.status
              ? {
                  status: old.status as PedidoStatus,
                  codigo: (old.codigo as string) || neu.codigo,
                  cliente: (old.cliente_nombre as string | null) ?? neu.cliente_nombre,
                  novedades: (old.novedades_carnicero as string | null) ?? null,
                }
              : prev.current.get(neu.id);
          handleChange(neu.id, fromSnap, toSnap(neu));
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [role, queryClient]);
}
