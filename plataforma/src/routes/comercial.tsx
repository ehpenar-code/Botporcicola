import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { RoleLayout } from "@/components/layout/role-layout";
import { PageBody, PageHeader, PageSkeleton } from "@/components/common/page";
import { PedidosTable } from "@/components/common/pedidos-table";
import { QueueTabs } from "@/components/common/queue-tabs";
import { CrearPedidoDemoButton, CrearPedidoManualButton } from "@/components/pedido/crear-pedido";
import type { PedidoStatus } from "@/lib/pedidos";
import { pedidosQueryOptions, requireRole } from "@/lib/queries";

const POR_VERIFICAR: PedidoStatus[] = ["capturado"];
const POR_AJUSTAR: PedidoStatus[] = ["en_correccion"];
const VERIFICADOS: PedidoStatus[] = ["verificado_comercial"];
/** Carnicero aceptó stock: enviar recibo al cliente. */
const POR_COBRAR: PedidoStatus[] = ["stock_verificado"];
/** Recibo enviado: esperar pago del cliente. */
const ESPERA_PAGO: PedidoStatus[] = ["pago_solicitado", "comprobante_recibido"];
const EN_PROCESO: PedidoStatus[] = ["liberado_produccion", "listo_despacho", "notificado_cliente"];
const HISTORICO: PedidoStatus[] = ["archivado", "rechazado", "cancelado"];

export const Route = createFileRoute("/comercial")({
  beforeLoad: async ({ context }) => {
    const me = await requireRole(context.queryClient, ["comercial"]);
    return { me };
  },
  head: () => ({ meta: [{ title: "Comercial · Porcicola Ops" }] }),
  component: ComercialPage,
});

function ComercialPage() {
  const { me } = Route.useRouteContext();
  const [tab, setTab] = useState("verificar");
  const allStatuses = [
    ...POR_VERIFICAR,
    ...POR_AJUSTAR,
    ...VERIFICADOS,
    ...POR_COBRAR,
    ...ESPERA_PAGO,
    ...EN_PROCESO,
    ...HISTORICO,
  ] as PedidoStatus[];
  const q = useQuery(pedidosQueryOptions(allStatuses));

  const queues = useMemo(() => {
    const list = q.data ?? [];
    const filter = (statuses: PedidoStatus[]) => list.filter((p) => statuses.includes(p.status));
    return [
      {
        value: "verificar",
        label: "Por verificar",
        count: filter(POR_VERIFICAR).length,
        content: (
          <PedidosTable
            pedidos={filter(POR_VERIFICAR)}
            emptyTitle="No hay pedidos por verificar"
            emptyDescription="Crea un pedido demo o espera uno del bot de WhatsApp."
          />
        ),
      },
      {
        value: "ajustar",
        label: "Por ajustar",
        count: filter(POR_AJUSTAR).length,
        hint: "Carnicero reportó faltantes. Contacta al cliente, edita y reenvía al Carnicero.",
        content: (
          <PedidosTable
            pedidos={filter(POR_AJUSTAR)}
            emptyTitle="Nada por ajustar"
            emptyDescription="Cuando el Carnicero marque «hay menos» o «no hay», aparecerán aquí."
          />
        ),
      },
      {
        value: "verificados",
        label: "En stock",
        count: filter(VERIFICADOS).length,
        hint: "Esperando que el Carnicero confirme disponibilidad.",
        content: (
          <PedidosTable
            pedidos={filter(VERIFICADOS)}
            emptyTitle="Nadie esperando stock"
            emptyDescription="Cuando verifiques un pedido, aparecerá aquí hasta que el Carnicero lo acepte."
          />
        ),
      },
      {
        value: "cobrar",
        label: "Generar recibo",
        count: filter(POR_COBRAR).length,
        hint: "Stock OK. Genera el recibo, compártelo al cliente por fuera de la página y marca que ya se lo enviaste.",
        content: (
          <PedidosTable
            pedidos={filter(POR_COBRAR)}
            emptyTitle="Nada por cobrar"
            emptyDescription="Cuando el Carnicero acepte el stock, aparecerán aquí."
          />
        ),
      },
      {
        value: "espera_pago",
        label: "Esperando pago",
        count: filter(ESPERA_PAGO).length,
        hint: "Cobro fuera de la app. Cuando recibas el pago o el efectivo, marca «Ya pagó» para liberar a corte.",
        content: (
          <PedidosTable
            pedidos={filter(ESPERA_PAGO)}
            emptyTitle="Ningún pago pendiente"
            emptyDescription="Tras marcar el recibo como enviado, los pedidos quedan aquí."
          />
        ),
      },
      {
        value: "proceso",
        label: "En proceso",
        count: filter(EN_PROCESO).length,
        content: <PedidosTable pedidos={filter(EN_PROCESO)} emptyTitle="Nada en proceso" timer="cola" />,
      },
      {
        value: "historico",
        label: "Histórico",
        count: filter(HISTORICO).length,
        content: <PedidosTable pedidos={filter(HISTORICO)} timer="ninguno" emptyTitle="Sin histórico aún" />,
      },
    ];
  }, [q.data]);

  return (
    <RoleLayout me={me}>
      <PageHeader
        title="Comercial"
        description="Verifica pedidos, ajusta faltantes, genera el recibo de cobro (fuera de la página) y confirma el pago para liberar el corte."
        actions={
          <>
            <CrearPedidoDemoButton />
            <CrearPedidoManualButton />
          </>
        }
      />
      <PageBody>{q.isLoading ? <PageSkeleton /> : <QueueTabs queues={queues} value={tab} onChange={setTab} />}</PageBody>
    </RoleLayout>
  );
}
