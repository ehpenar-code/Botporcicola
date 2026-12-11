import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { RoleLayout } from "@/components/layout/role-layout";
import { PageBody, PageHeader, Panel } from "@/components/common/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { isDemoMode } from "@/lib/demo-mode";
import { errorMessage } from "@/lib/pedidos";
import { requireRole } from "@/lib/queries";

export const Route = createFileRoute("/cuenta")({
  ssr: false,
  beforeLoad: async ({ context }) => {
    const me = await requireRole(context.queryClient, ["general", "comercial", "contable", "carnicero"]);
    return { me };
  },
  head: () => ({ meta: [{ title: "Mi cuenta · Porcicola Ops" }] }),
  component: CuentaPage,
});

function CuentaPage() {
  const { me } = Route.useRouteContext();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 4) {
      toast.error("La contraseña debe tener al menos 4 caracteres");
      return;
    }
    if (password !== confirm) {
      toast.error("Las contraseñas no coinciden");
      return;
    }
    setLoading(true);
    try {
      if (isDemoMode()) {
        toast.message("En modo demo no hay contraseña real. Desactiva VITE_DEMO_MODE para Auth.");
        return;
      }
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      toast.success("Contraseña actualizada");
      setPassword("");
      setConfirm("");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <RoleLayout me={me}>
      <PageHeader title="Mi cuenta" description="Cambia tu contraseña de acceso." />
      <PageBody>
        <Panel title="Cambiar contraseña" className="max-w-md">
          <form onSubmit={onSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="new-pw">Nueva contraseña</Label>
              <Input
                id="new-pw"
                type="password"
                required
                minLength={4}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm-pw">Confirmar</Label>
              <Input
                id="confirm-pw"
                type="password"
                required
                minLength={4}
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
            </div>
            <Button type="submit" disabled={loading}>
              {loading ? "Guardando…" : "Guardar contraseña"}
            </Button>
          </form>
        </Panel>
      </PageBody>
    </RoleLayout>
  );
}
