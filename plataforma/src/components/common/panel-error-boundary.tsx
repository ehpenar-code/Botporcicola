import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

type Props = { children: ReactNode; title?: string };
type State = { error: Error | null };

/** Evita que un fallo en un panel tumbe toda la página del pedido. */
export class PanelErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[PanelErrorBoundary]", error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-4">
          <p className="text-sm font-medium text-destructive">{this.props.title ?? "Este panel falló"}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {this.state.error.message || "Error inesperado. Puedes seguir con el resto del pedido."}
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="mt-3"
            onClick={() => this.setState({ error: null })}
          >
            Reintentar panel
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}
