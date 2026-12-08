-- Estado intermedio tras «Pago listo» de Comercial (antes de Contable).
-- Debe aplicarse en una sentencia separada del uso del enum (Postgres).

alter type public.pedido_status add value if not exists 'pago_marcado';
