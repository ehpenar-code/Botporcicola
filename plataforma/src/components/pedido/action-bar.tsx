import { useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useQuery } from "@tanstack/react-query";
import { Archive, Ban, CheckCircle2, CircleDollarSign, FileUp, Lock, Send, Undo2, XCircle, PackageCheck, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { isDemoMode } from "@/lib/demo-mode";
import { demoRegistrarComprobante, demoTransicionar } from "@/lib/demo-store";
import {
  ROLE_LABEL,
  allowedTransitions,
  errorMessage,
  formatCOP,
  pedidoMontoEsSegunPeso,
  type AppRole,
  type Pedido,
  type PedidoStatus,
} from "@/lib/pedidos";
import { configPagoQueryOptions, pedidoQueryOptions, type PedidoDetail } from "@/lib/queries";
import { Panel } from "@/components/common/page";

type ActionDef = {
  id: string;
  label: string;
  icon: ReactNode;
  variant: ButtonProps["variant"];
  to?: PedidoStatus;
  upload?: boolean;
  note?: { label: string; required: boolean };
  monto?: boolean;
  confirm?: { title: string; description: string };
  showPaymentInfo?: boolean;
  successToast?: string;
};

const BY_ACCION: Record<string, Omit<ActionDef, "id" | "to">> = {
  verificar_pedido: {
    label: "Pedido verificado",
    icon: <CheckCircle2 />,
    variant: "default",
    successToast: "Pedido verificado. Pasa al Carnicero para confirmar stock.",
  },
  verificar_stock: {
    label: "Hecho",
    icon: <PackageCheck />,
    variant: "success",
    successToast: "Stock OK. Comercial puede marcar el pago.",
  },
  rechazar_pedido: {
    label: "Rechazar",
    icon: <XCircle />,
    variant: "destructive",
    note: { label: "Motivo del rechazo", required: true },
    confirm: { title: "¿Rechazar este pedido?", description: "El pedido sale de las colas activas y queda en el histórico. Esta acción no se puede deshacer." },
  },
  enviar_a_correccion: { label: "Enviar a corrección", icon: <RotateCcw />, variant: "outline", note: { label: "¿Qué hay que corregir?", required: true } },
  regresar_a_captura: { label: "Regresar a captura", icon: <Undo2 />, variant: "outline" },
  solicitar_pago: {
    label: "Solicitar pago al cliente",
    icon: <Send />,
    variant: "default",
    showPaymentInfo: true,
    confirm: {
      title: "Solicitar pago al cliente",
      description: "Se enviará por WhatsApp el Nequi 3195658769, el monto y el QR de pago.",
    },
    successToast: "Instrucciones de pago enviadas al cliente",
  },
  marcar_pago_listo: {
    label: "Pago listo",
    icon: <CircleDollarSign />,
    variant: "success",
    // Un clic: usa valor a cobrar (monto_estimado). Sin modal.
    successToast: "Pago listo. Contable debe verificar el pago.",
  },
  verificar_pago: {
    label: "Pago verificado",
    icon: <CircleDollarSign />,
    variant: "success",
    confirm: {
      title: "¿Verificar este pago?",
      description: "Confirmas que el dinero está en la cuenta. Comercial podrá marcar listo para despacho.",
    },
    successToast: "Pago verificado. Comercial puede marcar listo para despacho.",
  },
  devolver_a_comercial: { label: "Devolver a ajuste", icon: <Undo2 />, variant: "outline", note: { label: "¿Qué hay que ajustar?", required: true } },
  cancelar_pedido: {
    label: "Cancelar pedido",
    icon: <Ban />,
    variant: "outline",
    note: { label: "Motivo de la cancelación", required: true },
    confirm: { title: "¿Cancelar el pedido?", description: "El pedido pasa al histórico como cancelado. Esta acción no se puede deshacer." },
  },
  validar_pago_y_liberar: {
    label: "Validar pago y liberar",
    icon: <CircleDollarSign />,
    variant: "success",
    monto: true,
    note: { label: "Nota (opcional)", required: false },
    confirm: { title: "Validar pago y liberar a producción", description: "Confirma que el dinero está en la cuenta." },
    successToast: "Pago validado. Pedido liberado a producción.",
  },
  rechazar_comprobante: { label: "Rechazar comprobante", icon: <XCircle />, variant: "outline", note: { label: "Motivo (se pedirá un nuevo comprobante)", required: true } },
  marcar_listo_despacho: {
    label: "Marcar listo para despacho",
    icon: <PackageCheck />,
    variant: "success",
    confirm: {
      title: "¿Pedido listo para despacho?",
      description:
        "Se detiene el cronómetro de producción (desde la verificación comercial). Con esto el trabajo queda terminado.",
    },
    successToast: "Pedido listo para despacho. Trabajo terminado.",
  },
  notificar_cliente_y_archivar: {
    label: "Notificar cliente y archivar",
    icon: <Archive />,
    variant: "default",
    confirm: { title: "Notificar cliente y archivar", description: "Se avisará al cliente que su pedido está listo (simulado) y el pedido quedará archivado." },
    successToast: "Mensaje simulado enviado al cliente. Pedido archivado.",
  },
  archivar: {
    label: "Archivar",
    icon: <Archive />,
    variant: "default",
    confirm: { title: "¿Archivar el pedido?", description: "El pedido pasará a Trabajos procesados." },
    successToast: "Pedido archivado",
  },
};

/** verificar_stock se hace en StockCheckPanel (listado de productos). */
const HIDDEN = new Set(["marcar_comprobante_recibido", "notificar_cliente", "verificar_stock"]);

function buildAction(status: PedidoStatus, accion: string, to: PedidoStatus): ActionDef {
  const base = { id: accion, to, ...BY_ACCION[accion]! };
  if (status === "en_correccion" && accion === "verificar_pedido") {
    return {
      ...base,
      label: "Reenviar a carnicero",
      successToast: "Pedido actualizado. Vuelve al Carnicero para confirmar stock.",
      confirm: {
        title: "¿Reenviar a carnicero?",
        description:
          "Confirma que ya hablaste con el cliente y actualizaste cantidades o quitaste productos. El Carnicero volverá a verificar stock.",
      },
    };
  }
  return base;
}

export function actionsFor(role: AppRole | null, status: PedidoStatus): ActionDef[] {
  const list: ActionDef[] = allowedTransitions(role, status)
    .filter((t) => !HIDDEN.has(t.accion))
    .map((t) => buildAction(status, t.accion, t.to));

  // Cinta de seguridad: solo Comercial (o General) marca «Pago listo»
  const puedeCobrar = role === "comercial" || role === "general";
  if (status === "stock_verificado" && puedeCobrar && !list.some((a) => a.id === "marcar_pago_listo")) {
    list.push(buildAction(status, "marcar_pago_listo", "pago_marcado"));
  }
  if (
    status === "pago_marcado" &&
    (role === "contable" || role === "general") &&
    !list.some((a) => a.id === "verificar_pago")
  ) {
    list.push(buildAction(status, "verificar_pago", "liberado_produccion"));
  }

  const canUpload = role === "general" || role === "contable";
  if (canUpload && (status === "pago_solicitado" || status === "comprobante_recibido")) {
    list.unshift({
      id: "adjuntar",
      label: status === "pago_solicitado" ? "Adjuntar comprobante" : "Adjuntar otro comprobante",
      icon: <FileUp />,
      variant: status === "pago_solicitado" ? "default" : "outline",
      upload: true,
      note: { label: "Nota (opcional)", required: false },
      successToast: "Comprobante registrado",
    });
  }
  // Primary actions on the right; Pago listo primero
  const order = (a: ActionDef) => {
    if (a.id === "marcar_pago_listo") return 2;
    if (a.variant === "default" || a.variant === "success") return 1;
    return 0;
  };
  return list.sort((a, b) => order(b) - order(a));
}

function readOnlyMessage(role: AppRole | null, status: PedidoStatus) {
  if (role === "carnicero" && status === "verificado_comercial")
    return "Marca cada producto y pulsa «Hecho» cuando termines.";
  if (role === "carnicero")
    return "Tu parte terminó al confirmar stock. Comercial y Contable siguen el pedido.";
  if (role === "contable" && status === "verificado_comercial")
    return "Esperando que el Carnicero confirme stock («Hecho»).";
  if (role === "comercial" && status === "stock_verificado")
    return "Cobra al cliente y pulsa «Pago listo» (botón verde arriba o abajo).";
  if (role === "comercial" && status === "pago_marcado")
    return "Esperando que Contable pulse «Pago verificado».";
  if (role === "contable" && status === "pago_marcado")
    return "Comercial marcó el cobro. Confirma con «Pago verificado».";
  if (role === "comercial" && status === "liberado_produccion")
    return "Pago verificado. Cuando el pedido esté listo, marca «Listo para despacho».";
  if (status === "listo_despacho") return "Trabajo terminado (listo para despacho). Solo lectura.";
  if (["archivado", "rechazado", "cancelado", "notificado_cliente"].includes(status))
    return "Pedido cerrado. Solo lectura.";
  const rol = role ? ROLE_LABEL[role] : "sin rol";
  return `No hay acciones disponibles para ${rol} en este estado.`;
}

export function ActionBar({ detail, role }: { detail: PedidoDetail; role: AppRole | null }) {
  const { pedido } = detail;
  const actions = actionsFor(role, pedido.status);
  const [active, setActive] = useState<ActionDef | null>(null);
  const queryClient = useQueryClient();
  const key = pedidoQueryOptions(pedido.id).queryKey;

  const mutation = useMutation({
    mutationFn: async (input: { action: ActionDef; nota: string; monto: number | null; file: File | null }) => {
      const { action, nota, monto, file } = input;
      if (action.upload) {
        if (isDemoMode()) {
          demoRegistrarComprobante(pedido.id, nota);
          return;
        }
        let path: string | null = null;
        if (file) {
          const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80);
          path = `${pedido.id}/${Date.now()}-${safe}`;
          const up = await supabase.storage.from("comprobantes").upload(path, file, { contentType: file.type });
          if (up.error) throw up.error;
        }
        const { error } = await supabase.rpc("registrar_comprobante", { p_pedido: pedido.id, p_file_path: path ?? "", p_nota: nota });
        if (error) throw error;
        return;
      }
      if (isDemoMode()) {
        demoTransicionar(pedido.id, action.to!, nota, monto, role);
        if (action.id === "solicitar_pago") {
          const wh = await fetch("/api/enlace/aviso-pago", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              pedido: {
                id: pedido.id,
                codigo: pedido.codigo,
                cliente_nombre: pedido.cliente_nombre,
                cliente_telefono: pedido.cliente_telefono,
                cliente_chat_id: pedido.cliente_chat_id,
                monto_estimado: pedido.monto_estimado,
              },
            }),
          });
          const whJson = (await wh.json().catch(() => ({}))) as { ok?: boolean; error?: string };
          if (!wh.ok || !whJson.ok) {
            toast.warning(whJson.error || "Pago solicitado en la app, pero el aviso WhatsApp (webhook) falló");
          }
        }
        return;
      }
      const { error } = await supabase.rpc("transicionar_pedido", {
        p_pedido: pedido.id,
        p_to: action.to!,
        p_nota: nota,
        ...(monto != null ? { p_monto_pagado: monto } : {}),
      });
      if (error) throw error;
      if (action.id === "solicitar_pago") {
        await fetch("/api/enlace/aviso-pago", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            pedido: {
              id: pedido.id,
              codigo: pedido.codigo,
              cliente_nombre: pedido.cliente_nombre,
              cliente_telefono: pedido.cliente_telefono,
              cliente_chat_id: pedido.cliente_chat_id,
              monto_estimado: pedido.monto_estimado,
            },
          }),
        });
      }
    },
    onMutate: async ({ action }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const prev = queryClient.getQueryData(key);
      const nextStatus: PedidoStatus | undefined = action.upload
        ? pedido.status === "pago_solicitado"
          ? "comprobante_recibido"
          : undefined
        : action.to;
      if (prev && nextStatus) {
        const now = new Date().toISOString();
        const patch: Partial<Pedido> = { status: nextStatus, status_changed_at: now };
        if (nextStatus === "pago_marcado" && action.id === "marcar_pago_listo") {
          const m = Number(pedido.monto_estimado);
          if (m > 0) patch.monto_pagado = m;
        }
        if (nextStatus === "liberado_produccion") patch.released_at = now;
        if (nextStatus === "listo_despacho") patch.prep_done_at = now;
        queryClient.setQueryData(key, { ...prev, pedido: { ...prev.pedido, ...patch } });
      }
      return { prev };
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev !== undefined) queryClient.setQueryData(key, ctx.prev);
      toast.error(errorMessage(e));
    },
    onSuccess: (_d, { action }) => {
      setActive(null);
      toast.success(action.successToast ?? "Acción registrada");
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({ queryKey: ["pedidos"] });
    },
  });

  function trigger(a: ActionDef) {
    if (a.id === "marcar_pago_listo") {
      const monto = Number(pedido.monto_estimado);
      if (!(monto > 0)) {
        toast.error("No hay valor a cobrar en el pedido.");
        return;
      }
      mutation.mutate({ action: a, nota: "", monto, file: null });
      return;
    }
    if (a.note || a.monto || a.upload || a.confirm) setActive(a);
    else mutation.mutate({ action: a, nota: "", monto: null, file: null });
  }

  return (
    <>
      {/* pr/pb extra: el badge "Powered by Netlify" tapa la esquina inferior derecha */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 pb-14 shadow-bar backdrop-blur md:left-60 md:pb-3 md:pr-44">
        <div className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-center md:px-8">
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground sm:mr-4">
            {actions.length === 0 ? (
              <>
                <Lock className="size-3.5" /> {readOnlyMessage(role, pedido.status)}
              </>
            ) : (
              <>
                Acciones disponibles para <span className="font-mono font-semibold text-foreground">{pedido.codigo}</span>
              </>
            )}
          </p>
          {actions.length > 0 && (
            <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:justify-center">
              {actions.map((a) => (
                <Button
                  key={a.id}
                  variant={a.variant}
                  onClick={() => trigger(a)}
                  disabled={mutation.isPending}
                  className={a.id === "marcar_pago_listo" ? "h-12 text-base font-semibold sm:h-11" : "h-10 sm:h-9"}
                >
                  {a.icon}
                  {a.label}
                </Button>
              ))}
            </div>
          )}
        </div>
      </div>
      <ActionDialog
        action={active}
        pedido={pedido}
        pending={mutation.isPending}
        onClose={() => setActive(null)}
        onSubmit={(v) => active && mutation.mutate({ action: active, ...v })}
      />
    </>
  );
}

/** Bloque grande: Comercial marca «Pago listo» tras stock OK. */
export function PagoListoPanel({ detail, role }: { detail: PedidoDetail; role: AppRole | null }) {
  const { pedido } = detail;
  const puedeCobrar = role === "comercial" || role === "general";
  if (pedido.status !== "stock_verificado" || !puedeCobrar) return null;

  const action = buildAction("stock_verificado", "marcar_pago_listo", "pago_marcado");
  const queryClient = useQueryClient();
  const key = pedidoQueryOptions(pedido.id).queryKey;

  const mutation = useMutation({
    mutationFn: async () => {
      const monto = Number(pedido.monto_estimado);
      if (!(monto > 0)) throw new Error("No hay valor a cobrar en el pedido.");
      if (isDemoMode()) {
        demoTransicionar(pedido.id, "pago_marcado", "", monto, role);
        return;
      }
      const { error } = await supabase.rpc("transicionar_pedido", {
        p_pedido: pedido.id,
        p_to: "pago_marcado",
        p_nota: "",
        p_monto_pagado: monto,
      });
      if (error) throw error;
    },
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: key });
      const prev = queryClient.getQueryData(key);
      if (prev) {
        const now = new Date().toISOString();
        const monto = Number(pedido.monto_estimado);
        queryClient.setQueryData(key, {
          ...prev,
          pedido: {
            ...prev.pedido,
            status: "pago_marcado" as PedidoStatus,
            status_changed_at: now,
            monto_pagado: monto > 0 ? monto : prev.pedido.monto_pagado,
          },
        });
      }
      return { prev };
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev !== undefined) queryClient.setQueryData(key, ctx.prev);
      toast.error(errorMessage(e));
    },
    onSuccess: () => {
      toast.success(action.successToast ?? "Pago listo");
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({ queryKey: ["pedidos"] });
    },
  });

  return (
    <Panel className="border-status-verificado/50 bg-status-verificado/10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="label-caps text-status-verificado">Cobro</p>
          <p className="mt-1 text-lg font-semibold">Stock OK — cobra y marca pago listo</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Valor a cobrar: <span className="font-semibold tabular text-foreground">{formatCOP(pedido.monto_estimado)}</span>
            . Contable deberá confirmar con «Pago verificado».
          </p>
        </div>
        <Button
          variant="success"
          size="lg"
          className="h-14 shrink-0 px-8 text-base font-semibold"
          onClick={() => mutation.mutate()}
          disabled={mutation.isPending}
        >
          <CircleDollarSign className="size-5" />
          {mutation.isPending ? "Registrando…" : "Pago listo"}
        </Button>
      </div>
    </Panel>
  );
}

/** Contable confirma el cobro marcado por Comercial. */
export function PagoVerificadoPanel({ detail, role }: { detail: PedidoDetail; role: AppRole | null }) {
  const { pedido } = detail;
  const puede = role === "contable" || role === "general";
  if (pedido.status !== "pago_marcado" || !puede) return null;

  const action = buildAction("pago_marcado", "verificar_pago", "liberado_produccion");
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const key = pedidoQueryOptions(pedido.id).queryKey;

  const mutation = useMutation({
    mutationFn: async () => {
      if (isDemoMode()) {
        demoTransicionar(pedido.id, "liberado_produccion", "", pedido.monto_pagado, role);
        return;
      }
      const { error } = await supabase.rpc("transicionar_pedido", {
        p_pedido: pedido.id,
        p_to: "liberado_produccion",
        p_nota: "",
      });
      if (error) throw error;
    },
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: key });
      const prev = queryClient.getQueryData(key);
      if (prev) {
        const now = new Date().toISOString();
        queryClient.setQueryData(key, {
          ...prev,
          pedido: {
            ...prev.pedido,
            status: "liberado_produccion" as PedidoStatus,
            status_changed_at: now,
            released_at: now,
          },
        });
      }
      return { prev };
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev !== undefined) queryClient.setQueryData(key, ctx.prev);
      toast.error(errorMessage(e));
    },
    onSuccess: () => {
      setOpen(false);
      toast.success(action.successToast ?? "Pago verificado");
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({ queryKey: ["pedidos"] });
    },
  });

  return (
    <>
      <Panel className="border-status-pago/40 bg-status-pago/10">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="label-caps text-status-pago">Verificación de pago</p>
            <p className="mt-1 text-lg font-semibold">Comercial marcó el cobro</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Monto: <span className="font-semibold tabular text-foreground">{formatCOP(pedido.monto_pagado ?? pedido.monto_estimado)}</span>
              . Confirma que el dinero está en la cuenta.
            </p>
          </div>
          <Button
            variant="success"
            size="lg"
            className="h-14 shrink-0 px-8 text-base font-semibold"
            onClick={() => setOpen(true)}
            disabled={mutation.isPending}
          >
            <CircleDollarSign className="size-5" />
            Pago verificado
          </Button>
        </div>
      </Panel>
      <ActionDialog
        action={open ? action : null}
        pedido={pedido}
        pending={mutation.isPending}
        onClose={() => setOpen(false)}
        onSubmit={() => mutation.mutate()}
      />
    </>
  );
}

function PaymentInfo() {
  const { data } = useQuery(configPagoQueryOptions);
  return (
    <div className="rounded-md border bg-muted/50 p-3 text-sm">
      <p className="label-caps mb-1">Instrucciones que recibirá el cliente</p>
      <p className="whitespace-pre-line">{data?.instrucciones || "Sin instrucciones configuradas."}</p>
      {data?.qr_url && <img src={data.qr_url} alt="Código QR de pago" className="mt-2 size-32 rounded border object-contain" />}
    </div>
  );
}

function ActionDialog({
  action,
  pedido,
  pending,
  onClose,
  onSubmit,
}: {
  action: ActionDef | null;
  pedido: Pedido;
  pending: boolean;
  onClose: () => void;
  onSubmit: (v: { nota: string; monto: number | null; file: File | null }) => void;
}) {
  return (
    <Dialog open={!!action} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        {action && <ActionDialogBody key={action.id} action={action} pedido={pedido} pending={pending} onClose={onClose} onSubmit={onSubmit} />}
      </DialogContent>
    </Dialog>
  );
}

function ActionDialogBody({
  action,
  pedido,
  pending,
  onClose,
  onSubmit,
}: {
  action: ActionDef;
  pedido: Pedido;
  pending: boolean;
  onClose: () => void;
  onSubmit: (v: { nota: string; monto: number | null; file: File | null }) => void;
}) {
  const [nota, setNota] = useState("");
  const [monto, setMonto] = useState<string>(String(pedido.monto_estimado ?? ""));
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (action.note?.required && !nota.trim()) return setError("Escribe una nota para continuar.");
    const montoNum = action.monto ? Number(monto) : null;
    if (action.monto && !(montoNum! > 0)) return setError("Indica el monto pagado.");
    onSubmit({ nota: nota.trim(), monto: montoNum, file });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>{action.confirm?.title ?? action.label}</DialogTitle>
        <DialogDescription>
          {action.confirm?.description ?? (
            <>
              Pedido <span className="font-mono">{pedido.codigo}</span> · {pedido.cliente_nombre}
            </>
          )}
        </DialogDescription>
      </DialogHeader>
      {action.showPaymentInfo && <PaymentInfo />}
      {action.upload && (
        <div>
          <Label htmlFor="a-file">Archivo del comprobante (imagen o PDF)</Label>
          <Input id="a-file" type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <p className="mt-1 text-xs text-muted-foreground">Opcional en el MVP: puedes registrar que llegó por WhatsApp sin adjuntar archivo.</p>
        </div>
      )}
      {action.monto && (
        <div>
          <Label htmlFor="a-monto">Monto pagado (COP)</Label>
          <Input id="a-monto" type="number" min="0" step="100" value={monto} onChange={(e) => setMonto(e.target.value)} />
          <p className="mt-1 text-xs text-muted-foreground">
            {pedidoMontoEsSegunPeso(pedido) ? "Valor real a cobrar (según peso)" : "Monto estimado del pedido"}:{" "}
            {formatCOP(pedido.monto_estimado)}
          </p>
        </div>
      )}
      {action.note && (
        <div>
          <Label htmlFor="a-nota">{action.note.label}</Label>
          <Textarea id="a-nota" value={nota} onChange={(e) => setNota(e.target.value)} rows={3} maxLength={1000} />
        </div>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Volver
        </Button>
        <Button type="submit" variant={action.variant === "outline" ? "default" : action.variant} disabled={pending}>
          {action.icon}
          {action.label}
        </Button>
      </DialogFooter>
    </form>
  );
}
