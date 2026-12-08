import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import {
  dismissOpsOverlay,
  subscribeOpsOverlay,
  type OpsAlert,
} from "@/lib/ops-notifications";

/** Aviso a pantalla completa: se cierra al tocar / hacer clic en cualquier parte. */
export function OpsNotifyOverlay() {
  const [alert, setAlert] = useState<OpsAlert | null>(null);

  useEffect(() => subscribeOpsOverlay(setAlert), []);

  if (!alert) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="ops-notify-title"
      aria-describedby="ops-notify-body"
      className="fixed inset-0 z-[200] flex cursor-pointer items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      onClick={dismissOpsOverlay}
      onTouchEnd={(e) => {
        e.preventDefault();
        dismissOpsOverlay();
      }}
    >
      <div className="pointer-events-none w-full max-w-md rounded-2xl border-2 border-primary/40 bg-card px-6 py-7 text-center shadow-2xl">
        <div className="mx-auto mb-4 grid size-14 place-items-center rounded-full bg-primary/15 text-primary">
          <Bell className="size-7" />
        </div>
        <p id="ops-notify-title" className="text-xl font-semibold leading-snug text-foreground">
          {alert.title}
        </p>
        <p id="ops-notify-body" className="mt-3 text-base leading-relaxed text-muted-foreground">
          {alert.body}
        </p>
        <p className="mt-6 text-sm font-medium text-primary">Toca la pantalla para cerrar</p>
      </div>
    </div>
  );
}
