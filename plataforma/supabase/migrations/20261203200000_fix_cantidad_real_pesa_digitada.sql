-- FIX CRÍTICO: en Disponible, cantidad_real debe ser el peso digitado (12.85),
-- no la cantidad pedida redondeada (13).
-- Pegar completo en Supabase → SQL Editor → Run.

create or replace function public.verificar_stock(
  p_pedido uuid,
  p_ajustes jsonb,
  p_novedades text default null
)
returns public.pedidos language plpgsql security definer set search_path = public as $$
declare
  v_role public.app_role := public.current_app_role();
  v_p public.pedidos;
  v_from public.pedido_status;
  v_item jsonb;
  v_linea_id uuid;
  v_estado text;
  v_qty numeric;
  v_novedades text := nullif(trim(coalesce(p_novedades, '')), '');
  v_hay_problemas boolean := false;
  v_to public.pedido_status;
  v_accion text;
begin
  if v_role is null or (v_role <> 'general' and v_role <> 'carnicero') then
    raise exception 'Solo el carnicero puede verificar stock' using errcode = '42501';
  end if;
  select * into v_p from public.pedidos where id = p_pedido for update;
  if not found then raise exception 'Pedido no encontrado'; end if;
  if v_p.status <> 'verificado_comercial' then
    raise exception 'El pedido no está pendiente de verificación de stock';
  end if;
  v_from := v_p.status;

  for v_item in select * from jsonb_array_elements(coalesce(p_ajustes, '[]'::jsonb))
  loop
    v_linea_id := (v_item->>'linea_id')::uuid;
    v_estado := coalesce(v_item->>'estado', 'ok');
    v_qty := coalesce((v_item->>'cantidad_disponible')::numeric, 0);
    if v_estado <> 'ok' then
      v_hay_problemas := true;
    end if;
    if v_estado = 'ok' then
      if v_qty <= 0 then
        raise exception 'Indica la cantidad real pesada (debe ser mayor que 0)';
      end if;
      update public.pedido_lineas set cantidad_real = v_qty
      where id = v_linea_id and pedido_id = p_pedido;
    elsif v_estado = 'no_disponible' then
      update public.pedido_lineas set cantidad_real = 0
      where id = v_linea_id and pedido_id = p_pedido;
    else
      if v_qty < 0 then raise exception 'La cantidad no puede ser negativa'; end if;
      update public.pedido_lineas set cantidad_real = v_qty
      where id = v_linea_id and pedido_id = p_pedido;
    end if;
  end loop;

  if v_hay_problemas then
    v_to := 'en_correccion';
    v_accion := 'stock_con_novedades';
  else
    v_to := 'stock_verificado';
    v_accion := 'verificar_stock';
  end if;

  update public.pedidos set
    monto_estimado = coalesce((
      select sum(round(coalesce(l.cantidad_real, l.cantidad) * l.precio_unitario))
      from public.pedido_lineas l where l.pedido_id = p_pedido
    ), 0),
    novedades_carnicero = v_novedades,
    status = v_to,
    status_changed_at = now(),
    updated_at = now()
  where id = p_pedido
  returning * into v_p;

  insert into public.pedido_eventos (pedido_id, actor_id, actor_role, accion, from_status, to_status, detalle)
  values (p_pedido, auth.uid(), v_role, v_accion, v_from, v_to, v_novedades);

  return v_p;
end $$;
