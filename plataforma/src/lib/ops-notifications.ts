import { toast } from "sonner";
import type { AppRole, PedidoStatus } from "@/lib/pedidos";

export type OpsNotifyPayload = {
  codigo: string;
  cliente?: string | null;
  fromStatus: PedidoStatus | null;
  toStatus: PedidoStatus;
  novedades?: string | null;
};

function playChime() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 880;
    gain.gain.value = 0.0001;
    osc.connect(gain);
    gain.connect(ctx.destination);
    const now = ctx.currentTime;
    gain.gain.exponentialRampToValueAtTime(0.12, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
    osc.start(now);
    osc.stop(now + 0.4);
    void ctx.resume();
  } catch {
    /* ignore autoplay / unsupported */
  }
}

async function ensurePermission() {
  if (typeof window === "undefined" || !("Notification" in window)) return false;
  if (Notification.permission === "granted") return true;
  if (Notification.permission === "denied") return false;
  try {
    const p = await Notification.requestPermission();
    return p === "granted";
  } catch {
    return false;
  }
}

function showBrowser(title: string, body: string) {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;
  try {
    new Notification(title, { body, tag: `porcicola-${Date.now()}` });
  } catch {
    /* ignore */
  }
}

export type OpsAlert = { title: string; body: string };

/** Decide si este rol debe enterarse del cambio de estado. */
export function alertForRole(role: AppRole | null | undefined, change: OpsNotifyPayload): OpsAlert | null {
  if (!role) return null;
  const { codigo, cliente, fromStatus, toStatus, novedades } = change;
  const quien = cliente?.trim() ? ` · ${cliente.trim()}` : "";

  // Carnicero: llegó pedido para stock (paso 3)
  if ((role === "carnicero" || role === "general") && toStatus === "verificado_comercial") {
    return {
      title: "Nuevo pedido para stock",
      body: `${codigo}${quien}: confirma disponibilidad y pulsa «Hecho».`,
    };
  }

  // Comercial: Carnicero cortó y empacó (stock OK)
  if ((role === "comercial" || role === "general") && toStatus === "stock_verificado" && fromStatus === "verificado_comercial") {
    return {
      title: "Carnicero cortó y empacó",
      body: `${codigo}${quien}: stock OK, pedido cortado y empacado. Ya puedes marcar «Pago listo».`,
    };
  }

  // Comercial: Carnicero mandó a corrección (faltantes)
  if (
    (role === "comercial" || role === "general") &&
    toStatus === "en_correccion" &&
    fromStatus === "verificado_comercial"
  ) {
    const detalle = novedades?.trim() ? ` Detalle: ${novedades.trim()}` : "";
    return {
      title: "Carnicero mandó a corrección",
      body: `${codigo}${quien}: reportó faltantes o novedades; el pedido volvió a Comercial.${detalle}`,
    };
  }

  // Contable: Comercial marcó pago listo
  if ((role === "contable" || role === "general") && toStatus === "pago_marcado") {
    return {
      title: "Pago listo — verifica",
      body: `${codigo}${quien}: Comercial marcó el cobro. Pulsa «Pago verificado».`,
    };
  }

  // Comercial: Contable verificó el pago
  if (
    (role === "comercial" || role === "general") &&
    toStatus === "liberado_produccion" &&
    fromStatus === "pago_marcado"
  ) {
    return {
      title: "Pago verificado",
      body: `${codigo}${quien}: Contable confirmó el pago. Ya puedes marcar «Listo para despacho».`,
    };
  }

  // Todos: proceso terminado
  if (toStatus === "listo_despacho") {
    return {
      title: "Pedido terminado",
      body: `${codigo}${quien}: marcado listo para despacho. El proceso acabó.`,
    };
  }

  return null;
}

let permissionAsked = false;

export async function notifyOps(role: AppRole | null | undefined, change: OpsNotifyPayload) {
  const alert = alertForRole(role, change);
  if (!alert) return;
  if (!permissionAsked) {
    permissionAsked = true;
    await ensurePermission();
  }
  playChime();
  showBrowser(alert.title, alert.body);
  toast.info(alert.title, { description: alert.body, duration: 8000 });
}
