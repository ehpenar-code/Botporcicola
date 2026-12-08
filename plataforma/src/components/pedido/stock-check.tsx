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
  formatCOP,
  formatQtyInput,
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
    cantidad_disponible: formatQtyInput(linea.cantidad, linea.unidad),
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
  precioUnitario,
  value,
  onChange,
  porDebajo,
}: {
  mode: "ok" | "cantidad_menor";
  lineaId: string;
  pedida: number;
  unidad: "KG" | "UND";
  precioUnitario: number;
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
  const qty = Number(value);
  const subtotal = Number.isFinite(qty) && qty > 0 ? Math.round(qty * precioUnitario) : null;
  const pad =
    unidad === "UND"
      ? ["1", "2", "3", "4", "5", "6", "7", "8", "9", "C", "0", "⌫"]
      : ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"];

  return (
    <div className="mt-3 space-y-3 rounded-md border bg-background p-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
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
            {" · "}
            {formatCOP(precioUnitario)} / {unidad}
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Valor de esta línea</p>
          <p className="text-2xl font-semibold tabular-nums leading-none">{subtotal != null ? formatCOP(subtotal) : "—"}</p>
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
                  onClick={() => onChange(formatQtyInput(n, unidad))}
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
  const valorRealPagar = useMemo(() => {
    return lineas.reduce((sum, l) => {
      const row = rowFor(rows, l);
      if (row.estado === "no_disponible") return sum;
      const qty = Number(row.cantidad_disponible);
      if (!(Number.isFinite(qty) && qty > 0)) return sum;
      return sum + Math.round(qty * l.precio_unitario);
    }, 0);
  }, [lineas, rows]);
  const montoPedido = useMemo(
    () => lineas.reduce((sum, l) => sum + Math.round(l.cantidad * l.precio_unitario), 0),
    [lineas],
  );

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
            // Enviar el peso exacto digitado (12.85), no redondeado a la cantidad pedida.
            cantidad_disponible: a.cantidad_disponible,
          })),
          p_novedades: novedades,
        });
        if (error) throw error;
      }
      return { hayProblemas, ajustes };
    },
    onSuccess: async (result) => {
      // Refresco optimista: cant. real = peso digitado (por si la DB aún tenía el RPC viejo).
      queryClient.setQueryData(key, (prev: PedidoDetail | undefined) => {
        if (!prev) return prev;
        return {
          ...prev,
          lineas: prev.lineas.map((l) => {
            const a = result.ajustes.find((x) => x.linea_id === l.id);
            if (!a) return l;
            return {
              ...l,
              cantidad_real:
                a.estado === "no_disponible" ? 0 : a.cantidad_disponible > 0 ? a.cantidad_disponible : l.cantidad_real,
            };
          }),
        };
      });
      await queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({ queryKey: ["pedidos"] });
      toast.success(
        result.hayProblemas
          ? "Novedades de stock enviadas a Comercial. Ellos contactan al cliente y ajustan el pedido."
          : "Stock OK. Pedido enviado a Comercial para marcar el pago.",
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
            const valor =
              real != null && real > 0 ? formatCOP(Math.round(real * l.precio_unitario)) : real === 0 ? formatCOP(0) : null;
            return (
              <li key={l.id} className="flex justify-between gap-2 border-b border-border/60 py-1 last:border-0">
                <span>
                  {l.nombre}{" "}
                  <span className="font-mono text-xs text-muted-foreground">
                    ({formatCantidad(l.cantidad, l.unidad)}
                    {real != null ? ` → ${formatCantidad(real, l.unidad)}` : ""})
                  </span>
                </span>
                <span className={cn("text-right font-medium", tone)}>
                  {label}
                  {valor ? <span className="mt-0.5 block font-mono text-xs text-foreground">{valor}</span> : null}
                </span>
              </li>
            );
          })}
        </ul>
        <p className="mt-3 flex justify-between border-t pt-2 text-sm font-semibold">
          <span>Valor real a cobrar</span>
          <span className="tabular">{formatCOP(pedido.monto_estimado)}</span>
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-lg border-2 border-status-verificado/40 bg-card p-4 shadow-sm">
      <h3 className="mb-1 flex items-center gap-2 text-base font-semibold">
        <PackageX className="size-5 text-status-verificado" />
        Disponibilidad de stock
      </h3>
      <p className="mb-4 text-sm text-muted-foreground">
        En <strong>Disponible</strong>, ingresa la cantidad real pesada en la balanza. Usa <strong>Hay menos</strong>{" "}
        si no alcanza lo pedido, o <strong>No hay</strong> si falta el producto. Si todo está OK, pasa a Contable; si
        hay faltantes, vuelve a Comercial.
      </p>
      <div className="mb-4 space-y-2">
        {pedido.preferencia_peso ? (
          <div
            className={cn(
              "rounded-md border px-3 py-2 text-sm",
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
        <div className="rounded-md border-2 border-violet-500/45 bg-violet-500/10 px-3 py-2.5 text-sm text-violet-950">
          <p className="font-semibold">Notas y novedades (léelas antes de pesar)</p>
          <p className="mt-1 whitespace-pre-line text-sm opacity-95">
            {pedido.notas_comercial?.trim() ? pedido.notas_comercial.trim() : "Sin notas comerciales."}
          </p>
          {pedido.novedades_carnicero?.trim() ? (
            <p className="mt-2 border-t border-violet-500/25 pt-2 whitespace-pre-line text-sm opacity-95">
              <span className="font-medium">Novedades previas: </span>
              {pedido.novedades_carnicero.trim()}
            </p>
          ) : null}
        </div>
      </div>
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
                    {l.codigo_plu} · pedido: {formatCantidad(l.cantidad, l.unidad)} ·{" "}
                    {formatCOP(l.precio_unitario)}/{l.unidad}
                  </p>
                </div>
                <p className="text-xs text-muted-foreground">
                  Pedido:{" "}
                  <span className="font-mono font-medium text-foreground">
                    {formatCOP(Math.round(l.cantidad * l.precio_unitario))}
                  </span>
                </p>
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
                                    ? formatQtyInput(l.cantidad, l.unidad)
                                    : value === "no_disponible"
                                      ? formatQtyInput(0, l.unidad)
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
                  precioUnitario={l.precio_unitario}
                  value={row.cantidad_disponible}
                  onChange={(next) => setRows((prev) => setQty(prev, l.id, next))}
                  porDebajo={pedido.preferencia_peso === "por_debajo"}
                />
              )}
              {row.estado === "no_disponible" ? (
                <p className="mt-2 text-sm text-muted-foreground">Valor de esta línea: {formatCOP(0)}</p>
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="mt-4 rounded-md border border-primary/30 bg-primary/5 p-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Valor real a pagar</p>
            <p className="text-3xl font-semibold tabular-nums">{formatCOP(valorRealPagar)}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Según el peso que ingresaste · pedido original: {formatCOP(montoPedido)}
              {valorRealPagar !== montoPedido ? (
                <span className="ml-1 font-medium text-foreground">
                  ({valorRealPagar > montoPedido ? "+" : ""}
                  {formatCOP(valorRealPagar - montoPedido)})
                </span>
              ) : null}
            </p>
          </div>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          Este monto queda en el pedido para Comercial / Contable al confirmar.
        </p>
      </div>

      <div className="mt-4 rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-sm">
        <p className="mb-1 flex items-center gap-1.5 font-medium text-amber-900">
          <AlertTriangle className="size-3.5" />
          Resumen al confirmar
        </p>
        <p className="text-muted-foreground">
          {hayProblemas
            ? "El pedido volverá a Comercial (Por ajustar) con el peso y el valor calculados, para que contacten al cliente."
            : "Todo OK: el pedido pasa a Comercial con el valor real; ellos marcan «Pago listo»."}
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
          Hecho
        </Button>
      </div>
    </div>
  );
}
