-- Incremental notes for existing DBs. Fresh projects should run
-- supabase/migrations/20261202120000_porcicola_ops.sql instead.

alter type public.pedido_status add value if not exists 'stock_verificado' after 'verificado_comercial';
