import type { Pedido, PedidoLinea } from "@/lib/pedidos";
import { formatCantidad } from "@/lib/pedidos";

export type StockLineaEstado = "ok" | "no_disponible" | "cantidad_menor";

export type StockLineaAjuste = {
  linea_id: string;
  codigo_plu: string;
  nombre: string;
  cantidad_pedida: number;
  unidad: PedidoLinea["unidad"];
  estado: StockLineaEstado;
  /** Cantidad que sí hay (obligatoria si estado = cantidad_menor; 0 si no_disponible). */
  cantidad_disponible: number;
};

export function buildMensajeStockCliente(pedido: Pedido, ajustes: StockLineaAjuste[]): string {
  const problemas = ajustes.filter((a) => a.estado !== "ok");
  const nombre = pedido.cliente_nombre?.split(" ")[0] || "cliente";
  if (problemas.length === 0) {
    return `Hola ${nombre}, revisamos tu pedido ${pedido.codigo}: todos los productos están disponibles. Pronto te enviaremos las instrucciones de pago.`;
  }
  const partes = problemas.map((a) => {
    if (a.estado === "no_disponible") {
      return `• ${a.nombre} (${a.codigo_plu}): no tenemos disponible`;
    }
    return `• ${a.nombre} (${a.codigo_plu}): pediste ${formatCantidad(a.cantidad_pedida, a.unidad)} y solo hay ${formatCantidad(a.cantidad_disponible, a.unidad)}`;
  });
  return `Hola ${nombre}, respecto a tu pedido ${pedido.codigo}, encontramos estos cambios de disponibilidad:\n\n${partes.join("\n")}\n\nContable te contactará para confirmar el pedido ajustado y el pago.`;
}

export function buildNovedadesStock(ajustes: StockLineaAjuste[]): string {
  const problemas = ajustes.filter((a) => a.estado !== "ok");
  if (problemas.length === 0) return "Stock OK: todos los productos disponibles.";
  return problemas
    .map((a) =>
      a.estado === "no_disponible"
        ? `${a.nombre}: NO disponible`
        : `${a.nombre}: solo ${formatCantidad(a.cantidad_disponible, a.unidad)} de ${formatCantidad(a.cantidad_pedida, a.unidad)}`,
    )
    .join(" · ");
}

/**
 * Botones rápidos de "hay menos", escalados a la cantidad pedida.
 * Siempre estrictamente menores a `pedida` y > 0.
 */
export function sugerenciasCantidadMenor(pedida: number, unidad: PedidoLinea["unidad"]): number[] {
  if (!(pedida > 0)) return [];

  const candidates: number[] =
    unidad === "UND"
      ? undPresets(pedida)
      : kgPresets(pedida);

  const unique = [...new Set(candidates.map((n) => roundQty(n, unidad)))]
    .filter((n) => n > 0 && n < pedida)
    .sort((a, b) => a - b);

  // Máximo 6 botones, repartidos si hay muchos.
  if (unique.length <= 6) return unique;
  const step = (unique.length - 1) / 5;
  return [...new Set([0, 1, 2, 3, 4, 5].map((i) => unique[Math.round(i * step)]))];
}

/**
 * Botones rápidos para "Disponible": cantidad pedida + cercanos (valor real pesado).
 * Incluye la cantidad pedida; puede ser un poco mayor (balanza).
 */
export function sugerenciasCantidadDisponible(pedida: number, unidad: PedidoLinea["unidad"]): number[] {
  if (!(pedida > 0)) return [];

  const candidates: number[] =
    unidad === "UND"
      ? [pedida, pedida + 1, pedida + 2, Math.max(1, pedida - 1), ...undPresets(pedida)]
      : [
          pedida,
          pedida + 0.1,
          pedida + 0.2,
          pedida + 0.5,
          pedida + 1,
          Math.max(0.1, pedida - 0.1),
          Math.max(0.1, pedida - 0.5),
          ...kgPresets(pedida),
        ];

  const unique = [...new Set(candidates.map((n) => roundQty(n, unidad)))]
    .filter((n) => n > 0)
    .sort((a, b) => a - b);

  // Prioriza la pedida y deja hasta 6 opciones a su alrededor
  const idx = unique.findIndex((n) => Math.abs(n - pedida) < 0.0001);
  if (unique.length <= 6) return unique;
  if (idx < 0) return unique.slice(0, 6);
  const start = Math.max(0, Math.min(idx - 2, unique.length - 6));
  return unique.slice(start, start + 6);
}

function undPresets(pedida: number): number[] {
  const out: number[] = [];
  // Mitades / tercios típicos + enteros cercanos
  out.push(1, 2, 3, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50);
  out.push(Math.floor(pedida / 2), Math.floor(pedida / 3), Math.floor((pedida * 2) / 3), pedida - 1);
  return out.filter((n) => Number.isFinite(n));
}

function kgPresets(pedida: number): number[] {
  const out: number[] = [];
  if (pedida <= 3) {
    out.push(0.5, 1, 1.5, 2, 2.5);
  } else if (pedida <= 10) {
    out.push(1, 2, 3, 4, 5, 6, 7, 8);
  } else if (pedida <= 30) {
    out.push(5, 8, 10, 12, 15, 18, 20, 25);
  } else {
    out.push(10, 15, 20, 25, 30, 40, 50, 60, 75, 100);
  }
  out.push(pedida / 2, (pedida * 2) / 3, pedida - (pedida >= 10 ? 1 : 0.5));
  return out.filter((n) => Number.isFinite(n));
}

function roundQty(n: number, unidad: PedidoLinea["unidad"]) {
  if (unidad === "UND") return Math.round(n);
  // 1 decimal para KG (carnicería típica)
  return Math.round(n * 10) / 10;
}
