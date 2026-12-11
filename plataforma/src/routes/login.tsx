import { useMemo, useState } from "react";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Beef } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isDemoMode } from "@/lib/demo-mode";
import { loginDemoRole } from "@/lib/demo-store";
import { ROLE_HOME, ROLE_LABEL, errorMessage, type AppRole } from "@/lib/pedidos";
import { meQueryOptions } from "@/lib/queries";

/** Correos sugeridos al elegir rol (la contraseña se escribe a mano). */
const ROLE_EMAIL: Record<AppRole, { email: string; fullName: string }> = {
  general: { email: "admin@porcicola.local", fullName: "Admin General" },
  comercial: { email: "comercial@porcicola.local", fullName: "Comercial" },
  contable: { email: "contable@porcicola.local", fullName: "Contable" },
  carnicero: { email: "carnicero@porcicola.local", fullName: "Carnicero" },
};

const ROLES: AppRole[] = ["general", "comercial", "contable", "carnicero"];

export const Route = createFileRoute("/login")({
  ssr: false,
  beforeLoad: async ({ context }) => {
    if (typeof window === "undefined") return;
    const me = await context.queryClient.fetchQuery({ ...meQueryOptions, staleTime: 0 });
    if (me?.role && me.active) {
      throw redirect({ to: ROLE_HOME[me.role] });
    }
  },
  head: () => ({ meta: [{ title: "Iniciar sesión · Porcicola Ops" }] }),
  component: LoginPage,
});

function LoginPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const demo = isDemoMode();
  const [step, setStep] = useState<"role" | "credentials">("role");
  const [selectedRole, setSelectedRole] = useState<AppRole | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const roleHint = useMemo(() => {
    if (!selectedRole) return null;
    return ROLE_EMAIL[selectedRole];
  }, [selectedRole]);

  function pickRole(role: AppRole) {
    setSelectedRole(role);
    setEmail(ROLE_EMAIL[role].email);
    setPassword("");
    setStep("credentials");
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      if (demo) {
        if (!selectedRole) throw new Error("Elige un rol");
        loginDemoRole(selectedRole);
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      }
      queryClient.removeQueries({ queryKey: ["me"] });
      const me = await queryClient.fetchQuery({ ...meQueryOptions, staleTime: 0 });
      if (!me?.role || !me.active) {
        if (!demo) await supabase.auth.signOut();
        throw new Error("Tu cuenta no tiene un rol activo.");
      }
      if (selectedRole && me.role !== selectedRole) {
        toast.message(`Entraste como ${ROLE_LABEL[me.role]} (la cuenta tiene ese rol).`);
      } else {
        toast.success(`Bienvenido, ${me.fullName || me.email}`);
      }
      await navigate({ to: ROLE_HOME[me.role], replace: true });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="mx-auto mb-3 grid size-12 place-items-center rounded-md bg-primary text-primary-foreground">
            <Beef className="size-6" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">Porcicola Ops</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {demo
              ? "Modo demo: elige rol y confirma con cualquier contraseña"
              : "Elige el área y luego escribe correo y contraseña"}
          </p>
        </div>

        {step === "role" ? (
          <div className="space-y-3 rounded-md border bg-card p-6 shadow-card">
            <p className="text-sm text-muted-foreground">Primero elige a qué vista quieres entrar.</p>
            <div className="grid gap-2">
              {ROLES.map((role) => (
                <Button
                  key={role}
                  variant={role === "general" ? "default" : "outline"}
                  disabled={loading}
                  onClick={() => pickRole(role)}
                >
                  {ROLE_LABEL[role]}
                </Button>
              ))}
            </div>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="space-y-4 rounded-md border bg-card p-6 shadow-card">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8"
                onClick={() => {
                  setStep("role");
                  setSelectedRole(null);
                  setPassword("");
                }}
              >
                <ArrowLeft className="size-4" />
              </Button>
              <div>
                <p className="text-sm font-medium">{selectedRole ? ROLE_LABEL[selectedRole] : "Iniciar sesión"}</p>
                {roleHint ? <p className="text-xs text-muted-foreground">{roleHint.fullName}</p> : null}
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Correo</Label>
              <Input
                id="email"
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Contraseña</Label>
              <Input
                id="password"
                type="password"
                required
                minLength={4}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Escribe tu contraseña"
              />
            </div>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "Entrando…" : "Entrar"}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
