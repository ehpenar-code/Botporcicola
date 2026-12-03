import { useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NEQUI_PAGO, QR_PAGO_PATH } from "@/lib/pago";
import { formatCantidad, formatCOP, formatDateTime, type Pedido, type PedidoLinea } from "@/lib/pedidos";
import { configPagoQueryOptions } from "@/lib/queries";

type Props = {
  pedido: Pedido;
  lineas?: PedidoLinea[];
  actions?: boolean;
};

/**
 * Recibo de cobro para que Comercial lo imprima, descargue o capture
 * y se lo envíe al cliente por fuera de la plataforma.
 */
export function ReciboPago({ pedido, lineas = [], actions = true }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const { data: config } = useQuery(configPagoQueryOptions);
  const qr = config?.qr_url || QR_PAGO_PATH;
  const instrucciones = config?.instrucciones?.trim() || `Nequi: ${NEQUI_PAGO}`;

  function printRecibo() {
    const node = ref.current;
    if (!node) return;
    const w = window.open("", "_blank", "noopener,noreferrer,width=720,height=900");
    if (!w) return;
    w.document.write(`<!doctype html><html><head><title>Recibo ${pedido.codigo}</title>
      <style>
        body{font-family:system-ui,sans-serif;margin:24px;color:#111}
        h1{font-size:20px;margin:0 0 4px}
        .muted{color:#666;font-size:13px}
        table{width:100%;border-collapse:collapse;margin-top:16px;font-size:14px}
        th,td{border-bottom:1px solid #ddd;padding:8px 4px;text-align:left}
        th{font-size:11px;text-transform:uppercase;color:#666}
        .total{font-size:22px;font-weight:700;margin-top:16px}
        .pay{margin-top:20px;padding:12px;border:1px solid #ddd;border-radius:8px}
        img{max-width:180px;height:auto;display:block;margin-top:8px}
      </style></head><body>${node.innerHTML}</body></html>`);
    w.document.close();
    setTimeout(() => {
      w.focus();
      w.print();
    }, 400);
  }

  return (
    <div className="space-y-3">
      <div ref={ref} className="rounded-lg border bg-background p-4 text-foreground shadow-sm">
        <h1 className="text-lg font-semibold tracking-tight">Recibo de pago · Porcicola</h1>
        <p className="text-sm text-muted-foreground">
          {pedido.codigo} · {formatDateTime(pedido.created_at)}
        </p>
        <div className="mt-3 text-sm">
          <p>
            <span className="text-muted-foreground">Cliente:</span> {pedido.cliente_nombre}
          </p>
          {pedido.cliente_telefono ? (
            <p>
              <span className="text-muted-foreground">Teléfono:</span> {pedido.cliente_telefono}
            </p>
          ) : null}
        </div>

        {lineas.length > 0 ? (
          <table className="mt-4 w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                <th className="py-2 pr-2 font-medium">Producto</th>
                <th className="py-2 pr-2 font-medium">Cant.</th>
                <th className="py-2 font-medium">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              {lineas.map((l) => (
                <tr key={l.id} className="border-b border-border/60">
                  <td className="py-2 pr-2">{l.nombre}</td>
                  <td className="py-2 pr-2 font-mono text-xs">{formatCantidad(l.cantidad, l.unidad)}</td>
                  <td className="py-2 font-mono text-xs">
                    {formatCOP(Math.round(l.cantidad * l.precio_unitario))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}

        <p className="mt-4 text-2xl font-semibold tabular-nums">Total: {formatCOP(pedido.monto_estimado)}</p>

        <div className="mt-4 rounded-md border bg-muted/40 p-3 text-sm">
          <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Cómo pagar</p>
          <p className="whitespace-pre-line">{instrucciones}</p>
          {qr ? <img src={qr} alt="QR de pago Nequi" className="mt-3 size-40 rounded border bg-white object-contain p-1" /> : null}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Comparte este recibo con el cliente por WhatsApp, llamada o en persona. El cobro se gestiona fuera de la
          plataforma.
        </p>
      </div>

      {actions ? (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={printRecibo}>
            <Printer />
            Imprimir / guardar PDF
          </Button>
          <Button type="button" variant="secondary" onClick={printRecibo}>
            <Download />
            Abrir para captura
          </Button>
        </div>
      ) : null}
    </div>
  );
}
