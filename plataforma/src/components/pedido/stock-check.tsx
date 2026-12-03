import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, PackageX } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { isDemoMode } from "@/lib/demo-mode";
import { demoVerificarStock } from "@/lib/demo-store";
import {
  errorMessage,
  formatCantidad,
  PREFERENCIA_PESO_HINT,
  PREFERENCIA_PESO_LABEL,
  type AppRole,
  type PedidoLinea,
} from "@/lib/pedidos";
import { pedidoQueryOptions, type PedidoDetail } from "@/lib/queries";
import {
  buildNovedadesStock,
  sugerenciasCantidadDisponible,
  sugerenciasCantidadMenor,
  type StockLineaAjuste,
  type StockLineaEstado,
} from "@/lib/stock";
import { cn } from "@/lib/utils";

type RowState = {
  linea_id: string;
  estado: StockLineaEstado;
  cantidad_disponible: string;
};

function defaultRow(linea: PedidoLinea): RowState {
  return {
    linea_id: linea.id,
    estado: "ok",
    cantidad_disponible: String(linea.cantidad),
  };
}

/** Reconciliá el estado local con las líneas actuales (tras editar/guardar el pedido). */
function syncRows(prev: RowState[], lineas: PedidoLinea[]): RowState[] {
  return lineas.map((l) => {
    const existing = prev.find((r) => r.linea_id === l.id);
    if (!existing) return defaultRow(l);
    // Conserva lo digitado (peso real / hay menos); solo crea fila si la línea es nueva.
    return existing;
  });
}

function rowFor(rows: RowState[], linea: PedidoLinea): RowState {
  return rows.find((r) => r.linea_id === linea.id) ?? defaultRow(linea);
}

function setQty(prev: RowState[], lineaId: string, qty: string): RowState[] {
  return prev.map((r) => (r.linea_id === lineaId ? { ...r, cantidad_disponible: qty } : r));
}

function appendDigit(current: string, digit: string, allowDecimal: boolean): string {
  if (digit === ".") {
    if (!allowDecimal || current.includes(".")) return current;
    return current === "" ? "0." : `${current}.`;
  }
  if (current === "0" && digit !== ".") return digit;
  // Evitar pantallas enormes por toques accidentales
  if (current.replace(".", "").length >= 6) return current;
  return `${current}${digit}`;
}

function backspaceQty(current: string): string {
  if (current.length <= 1) return "";
  return current.slice(0, -1);
}

function CantidadRealPicker({
  mode,
  lineaId,
  pedida,
  unidad,
  value,
  onChange,
  porDebajo,
}: {
  mode: "ok" | "cantidad_menor";
  lineaId: string;
  pedida: number;
  unidad: "KG" | "UND";
  value: string;
  onChange: (next: string) => void;
  porDebajo?: boolean;
}) {
  const presets = useMemo(() => {
    if (mode === "cantidad_menor") return sugerenciasCantidadMenor(pedida, unidad);
    if (porDebajo) {
      // Incluye el nominal (tope) + opciones menores
      return [...new Set([pedida, ...sugerenciasCantidadMenor(pedida, unidad)])]
        .filter((n) => n > 0 && n <= pedida)
        .sort((a, b) => a - b)
        .slice(-6);
    }
    return sugerenciasCantidadDisponible(pedida, unidad);
  }, [mode, pedida, unidad, porDebajo]);
  const selected = Number(value);
  const pad =
    unidad === "UND"
      ? ["1", "2", "3", "4", "5", "6", "7", "8", "9", "C", "0", "⌫"]
      : ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"];

  return (
    <div className="mt-3 space-y-3 rounded-md border bg-background p-3">
      <div className="flex items-end justify-between gap-2">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {mode === "ok" ? "Cantidad real pesada" : "Cantidad disponible"}
          </p>
          <p className="text-3xl font-semibold tabular-nums leading-none">
            {value === "" ? "—" : value}
            <span className="ml-1 text-base font-medium text-muted-foreground">{unidad}</span>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {mode === "ok"
              ? porDebajo
                ? `Pedido: ${formatCantidad(pedida, unidad)} · no te pases de ese peso`
                : `Pedido: ${formatCantidad(pedida, unidad)} · ingresa lo que marca la balanza`
              : `Pedido: ${formatCantidad(pedida, unidad)} · debe ser menor`}
          </p>
        </div>
      </div>

      {presets.length > 0 ? (
        <div>
          <p className="mb-2 text-xs font-medium text-muted-foreground">Elige rápido</p>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {presets.map((n) => {
              const active = Number.isFinite(selected) && Math.abs(selected - n) < 0.0001;
              return (
                <Button
                  key={n}
                  type="button"
                  size="lg"
                  className="h-12 text-base font-semibold"
                  variant={active ? "default" : "outline"}
                  onClick={() => onChange(String(n))}
                >
                  {formatCantidad(n, unidad)}
                </Button>
              );
            })}
          </div>
        </div>
      ) : null}

      <div>
        <p className="mb-2 text-xs font-medium text-muted-foreground">O escribe con el teclado</p>
        <div className="grid grid-cols-3 gap-2">
          {pad.map((key) => (
            <Button
              key={`${lineaId}-${mode}-${key}`}
              type="button"
              size="lg"
              variant={key === "C" || key === "⌫" ? "secondary" : "outline"}
              className="h-14 text-xl font-semibold"
              onClick={() => {
                if (key === "C") onChange("");
                else if (key === "⌫") onChange(backspaceQty(value));
                else onChange(appendDigit(value, key, unidad === "KG"));
              }}
            >
              {key}
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function StockCheckPanel({ detail, role }: { detail: PedidoDetail; role: AppRole | null }) {
  const { pedido, lineas } = detail;
  const canEdit =
    (role === "carnicero" || role === "general") && pedido.status === "verificado_comercial";
  const queryClient = useQueryClient();
  const key = pedidoQueryOptions(pedido.id).queryKey;

  const [rows, setRows] = useState<RowState[]>(() => lineas.map(defaultRow));

  // Tras “Guardar cambios” las líneas (ids/cantidades) cambian; hay que alinear el estado local.
  const lineasKey = lineas.map((l) => `${l.id}:${l.cantidad}`).join("|");
  useEffect(() => {
    setRows((prev) => syncRows(prev, lineas));
    // lineasKey captura ids + cantidades; lineas se lee del render actual.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sync solo cuando cambia el contenido
  }, [lineasKey]);

  const ajustes: StockLineaAjuste[] = useMemo(
    () =>
      lineas.map((l) => {
        const row = rowFor(rows, l);
        const qty = Number(row.cantidad_disponible);
        return {
          linea_id: l.id,
          codigo_plu: l.codigo_plu,
          nombre: l.nombre,
          cantidad_pedida: l.cantidad,
          unidad: l.unidad,
          estado: row.estado,
          cantidad_disponible:
            row.estado === "no_disponible" ? 0 : Number.isFinite(qty) && qty > 0 ? qty : 0,
        };
      }),
    [lineas, rows],
  );

  const novedades = buildNovedadesStock(ajustes);
  const hayProblemas = ajustes.some((a) => a.estado !== "ok");

  const mutation = useMutation({
    mutationFn: async () => {
      const pref = pedido.preferencia_peso;
      for (const a of ajustes) {
        if (a.estado === "ok") {
          if (!(a.cantidad_disponible > 0)) {
            throw new Error(`Indica la cantidad real pesada para ${a.nombre}`);
          }
          if (pref === "por_debajo" && a.cantidad_disponible > a.cantidad_pedida) {
            throw new Error(
              `El cliente pidió peso por debajo del nominal. Para ${a.nombre} no te pases de ${formatCantidad(a.cantidad_pedida, a.unidad)}.`,
            );
          }
          if (pref !== "por_debajo" && a.cantidad_disponible < a.cantidad_pedida) {
            throw new Error(
              `Para ${a.nombre} la cantidad pesada es menor a la pedida. Usa «Hay menos» en lugar de Disponible.`,
            );
          }
        }
        if (a.estado === "cantidad_menor") {
          if (!(a.cantidad_disponible > 0 && a.cantidad_disponible < a.cantidad_pedida)) {
            throw new Error(`Indica una cantidad menor a la pedida para ${a.nombre}`);
          }
        }
      }
      if (isDemoMode()) {
        demoVerificarStock(
          pedido.id,
          ajustes.map((a) => ({
            linea_id: a.linea_id,
            estado: a.estado,
            cantidad_disponible: a.cantidad_disponible,
          })),
          novedades,
        );
      } else {
        const { error } = await supabase.rpc("verificar_stock", {
          p_pedido: pedido.id,
          p_ajustes: ajustes.map((a) => ({
            linea_id: a.linea_id,
            estado: a.estado,
            cantidad_disponible: a.cantidad_disponible,
          })),
          p_novedades: novedades,
        });
        if (error) throw error;
      }
      return { hayProblemas };
    },
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({ queryKey: ["pedidos"] });
      toast.success(
        result.hayProblemas
          ? "Novedades de stock enviadas a Comercial. Ellos contactan al cliente y ajustan el pedido."
          : "Stock OK. Pedido enviado a Contable para cobro.",
      );
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (!canEdit && pedido.status !== "stock_verificado" && pedido.status !== "en_correccion" && !pedido.novedades_carnicero) {
    return null;
  }

  if (!canEdit) {
    if (!pedido.novedades_carnicero && !lineas.some((l) => l.cantidad_real != null)) return null;
    return (
      <div className="rounded-lg border border-status-verificado/30 bg-status-verificado/5 p-4">
        <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
          <CheckCircle2 className="size-4 text-status-verificado" />
          Disponibilidad (carnicero)
        </h3>
        <p className="mb-3 text-sm text-muted-foreground">{pedido.novedades_carnicero || "—"}</p>
        <ul className="space-y-1 text-sm">
          {lineas.map((l) => {
            const real = l.cantidad_real;
            let label = "OK";
            let tone = "text-success";
            if (real == null) label = "Sin dato";
            else if (real === 0) {
              label = "No disponible";
              tone = "text-destructive";
            } else if (real < l.cantidad) {
              label = `Solo ${formatCantidad(real, l.unidad)}`;
              tone = "text-amber-700";
            }
            return (
              <li key={l.id} className="flex justify-between gap-2 border-b border-border/60 py-1 last:border-0">
                <span>
                  {l.nombre}{" "}
                  <span className="font-mono text-xs text-muted-foreground">
                    ({formatCantidad(l.cantidad, l.unidad)})
                  </span>
                </span>
                <span className={cn("font-medium", tone)}>{label}</span>
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  return (
    <div className="rounded-lg border-2 border-status-verificado/40 bg-card p-4 shadow-sm">
      <h3 className="mb-1 flex items-center gap-2 text-base font-semibold">
        <PackageX className="size-5 text-status-verificado" />
        Verificar disponibilidad de stock
      </h3>
      <p className="mb-4 text-sm text-muted-foreground">
        En <strong>Disponible</strong>, ingresa la cantidad real pesada en la balanza. Usa <strong>Hay menos</strong>{" "}
        si no alcanza lo pedido, o <strong>No hay</strong> si falta el producto. Si todo está OK, pasa a Contable; si
        hay faltantes, vuelve a Comercial.
      </p>
      {pedido.preferencia_peso ? (
        <div
          className={cn(
            "mb-4 rounded-md border px-3 py-2 text-sm",
            pedido.preferencia_peso === "por_debajo"
              ? "border-amber-500/40 bg-amber-500/10 text-amber-950"
              : "border-sky-500/40 bg-sky-500/10 text-sky-950",
          )}
        >
          <p className="font-semibold">
            Preferencia del cliente: {PREFERENCIA_PESO_LABEL[pedido.preferencia_peso]}
          </p>
          <p className="mt-0.5 text-sm opacity-90">{PREFERENCIA_PESO_HINT[pedido.preferencia_peso]}</p>
        </div>
      ) : null}
      {hayProblemas ? (
        <p className="mb-4 rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-sm text-amber-950">
          Hay novedades: al confirmar, el pedido irá a <strong>Comercial → Por ajustar</strong>.
        </p>
      ) : null}
      <div className="space-y-3">
        {lineas.map((l) => {
          const row = rowFor(rows, l);
          return (
            <div key={l.id} className="rounded-md border bg-muted/30 p-3">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <p className="font-medium">{l.nombre}</p>
                  <p className="font-mono text-xs text-muted-foreground">
                    {l.codigo_plu} · pedido: {formatCantidad(l.cantidad, l.unidad)}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["ok", "Disponible"],
                    ["cantidad_menor", "Hay menos"],
                    ["no_disponible", "No hay"],
                  ] as const
                ).map(([value, label]) => (
                  <Button
                    key={value}
                    type="button"
                    size="sm"
                    variant={row.estado === value ? (value === "ok" ? "success" : value === "no_disponible" ? "destructive" : "default") : "outline"}
                    onClick={() =>
                      setRows((prev) =>
                        prev.map((r) =>
                          r.linea_id === l.id
                            ? {
                                ...r,
                                estado: value,
                                cantidad_disponible:
                                  value === "ok"
                                    ? String(l.cantidad)
                                    : value === "no_disponible"
                                      ? "0"
                                      : r.estado === "cantidad_menor"
                                        ? r.cantidad_disponible
                                        : "",
                              }
                            : r,
                        ),
                      )
                    }
                  >
                    {label}
                  </Button>
                ))}
              </div>
              {(row.estado === "ok" || row.estado === "cantidad_menor") && (
                <CantidadRealPicker
                  mode={row.estado}
                  lineaId={l.id}
                  pedida={l.cantidad}
                  unidad={l.unidad}
                  value={row.cantidad_disponible}
                  onChange={(next) => setRows((prev) => setQty(prev, l.id, next))}
                  porDebajo={pedido.preferencia_peso === "por_debajo"}
                />
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-4 rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-sm">
        <p className="mb-1 flex items-center gap-1.5 font-medium text-amber-900">
          <AlertTriangle className="size-3.5" />
          Resumen al confirmar
        </p>
        <p className="text-muted-foreground">
          {hayProblemas
            ? "El pedido volverá a Comercial (Por ajustar) para que contacten al cliente y editen cantidades o productos. No se envía WhatsApp automático."
            : "Todo OK: el pedido pasa a Contable para solicitar el pago."}
        </p>
        {hayProblemas ? (
          <pre className="mt-2 whitespace-pre-wrap font-sans text-muted-foreground">{novedades}</pre>
        ) : null}
      </div>

      <div className="mt-4 flex justify-end">
        <Button
          variant="success"
          disabled={mutation.isPending}
          onClick={() => mutation.mutate()}
          className="h-10"
        >
          <CheckCircle2 />
          Confirmar disponibilidad
        </Button>
      </div>
    </div>
  );
}
