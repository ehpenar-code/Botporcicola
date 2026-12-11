import { formatCOP, STATUS_LABEL, type Pedido, type PedidoLinea } from "@/lib/pedidos";

export type FacturaExportFormat = "json" | "csv" | "xls" | "tsv";

export type FacturaPayload = {
  factura: {
    codigo: string;
    pedido_id: string;
    fecha: string;
    estado: string;
    cliente: {
      nombre: string | null;
      telefono: string | null;
      cedula: string | null;
      direccion: string | null;
      barrio: string | null;
      ciudad: string | null;
    };
    montos: {
      estimado: number;
      pagado: number | null;
    };
    preferencia_peso: string | null;
    notas_comercial: string | null;
    novedades_carnicero: string | null;
    lineas: Array<{
      codigo_plu: string;
      nombre: string;
      unidad: string;
      cantidad_pedida: number;
      cantidad_real: number | null;
      precio_unitario: number;
      subtotal: number;
    }>;
    /** Campo reservado para integración futura con Siesa */
    siesa: {
      tipodoc: string;
      observacion: string;
    };
  };
};

export function buildFactura(pedido: Pedido, lineas: PedidoLinea[]): FacturaPayload {
  const rows = lineas.map((l) => {
    const qty = l.cantidad_real != null ? l.cantidad_real : l.cantidad;
    return {
      codigo_plu: l.codigo_plu,
      nombre: l.nombre,
      unidad: l.unidad,
      cantidad_pedida: l.cantidad,
      cantidad_real: l.cantidad_real,
      precio_unitario: l.precio_unitario,
      subtotal: Math.round(qty * l.precio_unitario),
    };
  });
  return {
    factura: {
      codigo: pedido.codigo,
      pedido_id: pedido.id,
      fecha: pedido.created_at,
      estado: STATUS_LABEL[pedido.status] ?? pedido.status,
      cliente: {
        nombre: pedido.cliente_nombre,
        telefono: pedido.cliente_telefono,
        cedula: pedido.cliente_cedula,
        direccion: pedido.cliente_direccion,
        barrio: pedido.cliente_barrio,
        ciudad: pedido.cliente_ciudad,
      },
      montos: {
        estimado: pedido.monto_estimado,
        pagado: pedido.monto_pagado,
      },
      preferencia_peso: pedido.preferencia_peso,
      notas_comercial: pedido.notas_comercial,
      novedades_carnicero: pedido.novedades_carnicero,
      lineas: rows,
      siesa: {
        tipodoc: "FV",
        observacion: `Pedido Porcicola ${pedido.codigo}`,
      },
    },
  };
}

function escapeCsv(v: string | number | null | undefined) {
  const s = v == null ? "" : String(v);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function escapeXml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function facturaToJson(items: FacturaPayload[]): string {
  return JSON.stringify(items.length === 1 ? items[0] : { facturas: items }, null, 2);
}

export function facturaToCsv(items: FacturaPayload[], sep = ","): string {
  const header = [
    "codigo",
    "fecha",
    "estado",
    "cliente",
    "cedula",
    "telefono",
    "monto_pagado",
    "monto_estimado",
    "plu",
    "producto",
    "unidad",
    "cantidad_pedida",
    "cantidad_real",
    "precio_unitario",
    "subtotal",
  ];
  const lines = [header.join(sep)];
  for (const item of items) {
    const f = item.factura;
    if (f.lineas.length === 0) {
      lines.push(
        [
          f.codigo,
          f.fecha,
          f.estado,
          f.cliente.nombre,
          f.cliente.cedula,
          f.cliente.telefono,
          f.montos.pagado,
          f.montos.estimado,
          "",
          "",
          "",
          "",
          "",
          "",
          "",
        ]
          .map(escapeCsv)
          .join(sep),
      );
      continue;
    }
    for (const l of f.lineas) {
      lines.push(
        [
          f.codigo,
          f.fecha,
          f.estado,
          f.cliente.nombre,
          f.cliente.cedula,
          f.cliente.telefono,
          f.montos.pagado,
          f.montos.estimado,
          l.codigo_plu,
          l.nombre,
          l.unidad,
          l.cantidad_pedida,
          l.cantidad_real,
          l.precio_unitario,
          l.subtotal,
        ]
          .map(escapeCsv)
          .join(sep),
      );
    }
  }
  return lines.join("\n");
}

/** SpreadsheetML (.xls) abierto por Excel / LibreOffice — sin dependencia extra. */
export function facturaToXls(items: FacturaPayload[]): string {
  const rows: string[][] = [
    [
      "codigo",
      "fecha",
      "estado",
      "cliente",
      "cedula",
      "telefono",
      "monto_pagado",
      "producto",
      "unidad",
      "cantidad_real",
      "precio_unitario",
      "subtotal",
    ],
  ];
  for (const item of items) {
    const f = item.factura;
    for (const l of f.lineas.length ? f.lineas : [{ nombre: "", unidad: "", cantidad_real: null, precio_unitario: 0, subtotal: 0, codigo_plu: "", cantidad_pedida: 0 }]) {
      rows.push([
        f.codigo,
        f.fecha,
        f.estado,
        f.cliente.nombre ?? "",
        f.cliente.cedula ?? "",
        f.cliente.telefono ?? "",
        String(f.montos.pagado ?? ""),
        l.nombre,
        l.unidad,
        String(l.cantidad_real ?? l.cantidad_pedida ?? ""),
        String(l.precio_unitario),
        String(l.subtotal),
      ]);
    }
  }
  const table = rows
    .map(
      (r) =>
        `<Row>${r.map((c) => `<Cell><Data ss:Type="String">${escapeXml(c)}</Data></Cell>`).join("")}</Row>`,
    )
    .join("");
  return `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Worksheet ss:Name="Facturas"><Table>${table}</Table></Worksheet>
</Workbook>`;
}

export function serializeFacturas(items: FacturaPayload[], format: FacturaExportFormat): { mime: string; ext: string; body: string } {
  if (format === "json") return { mime: "application/json", ext: "json", body: facturaToJson(items) };
  if (format === "tsv") return { mime: "text/tab-separated-values", ext: "tsv", body: facturaToCsv(items, "\t") };
  if (format === "xls") return { mime: "application/vnd.ms-excel", ext: "xls", body: facturaToXls(items) };
  return { mime: "text/csv;charset=utf-8", ext: "csv", body: "\uFEFF" + facturaToCsv(items, ",") };
}

export function downloadTextFile(filename: string, body: string, mime: string) {
  const blob = new Blob([body], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function facturaFilename(items: FacturaPayload[], format: FacturaExportFormat) {
  const { ext } = serializeFacturas(items, format);
  if (items.length === 1) return `factura-${items[0]!.factura.codigo}.${ext}`;
  return `facturas-${items.length}.${ext}`;
}

export function resumenFacturaLabel(pedido: Pedido) {
  const monto = pedido.monto_pagado ?? pedido.monto_estimado;
  return `${pedido.codigo} · ${pedido.cliente_nombre ?? "Sin nombre"} · ${formatCOP(monto)}`;
}
