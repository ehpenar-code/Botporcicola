-- Si el carnicero reporta faltantes, el pedido vuelve a Comercial (en_correccion)
-- en lugar de avisar por WhatsApp. Todo OK sigue a stock_verificado (Contable).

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
      -- Guardar el peso digitado por el carnicero (ej. 12.85), NO la cantidad pedida.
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

-- Al reenviar desde en_correccion → verificado_comercial, limpia cantidad_real para nueva verificación
create or replace function public.transicionar_pedido(p_pedido uuid, p_to public.pedido_status, p_nota text default null, p_monto_pagado numeric default null)
returns public.pedidos language plpgsql security definer set search_path = public as $$
declare
  v_role public.app_role := public.current_app_role();
  v_p public.pedidos;
  v_from public.pedido_status;
  v_allowed public.app_role;
  v_accion text;
  v_nota_req boolean;
  v_nota text := nullif(trim(coalesce(p_nota, '')), '');
begin
  if v_role is null then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  select * into v_p from public.pedidos where id = p_pedido for update;
  if not found then
    raise exception 'Pedido no encontrado';
  end if;
  v_from := v_p.status;

  select r.rol::public.app_role, r.accion, r.nota into v_allowed, v_accion, v_nota_req
  from (values
    ('capturado','verificado_comercial','comercial','verificar_pedido',false),
    ('capturado','rechazado','comercial','rechazar_pedido',true),
    ('capturado','en_correccion','comercial','enviar_a_correccion',true),
    ('verificado_comercial','stock_verificado','carnicero','verificar_stock',false),
    ('stock_verificado','pago_solicitado','contable','solicitar_pago',false),
    ('stock_verificado','en_correccion','contable','devolver_a_comercial',true),
    ('en_correccion','capturado','comercial','regresar_a_captura',false),
    ('en_correccion','verificado_comercial','comercial','verificar_pedido',false),
    ('pago_solicitado','comprobante_recibido','contable','marcar_comprobante_recibido',false),
    ('pago_solicitado','cancelado','contable','cancelar_pedido',true),
    ('comprobante_recibido','liberado_produccion','contable','validar_pago_y_liberar',false),
    ('comprobante_recibido','pago_solicitado','contable','rechazar_comprobante',true),
    ('liberado_produccion','listo_despacho','carnicero','marcar_listo_despacho',false),
    ('listo_despacho','notificado_cliente','contable','notificar_cliente',false),
    ('listo_despacho','archivado','contable','notificar_cliente_y_archivar',false),
    ('notificado_cliente','archivado','contable','archivar',false)
  ) as r(desde, hacia, rol, accion, nota)
  where r.desde = v_from::text and r.hacia = p_to::text;

  if v_accion is null then
    raise exception 'Transición no permitida: % → %', v_from, p_to;
  end if;
  if v_role <> 'general' and v_role <> v_allowed then
    raise exception 'Tu rol no puede realizar esta acción' using errcode = '42501';
  end if;
  if v_nota_req and v_nota is null then
    raise exception 'Debes escribir una nota para esta acción';
  end if;
  if p_to = 'liberado_produccion' and (p_monto_pagado is null or p_monto_pagado <= 0) then
    raise exception 'Indica el monto pagado';
  end if;

  update public.pedidos set
    status = p_to,
    status_changed_at = now(),
    updated_at = now(),
    verified_at = case when p_to = 'verificado_comercial' then now() else verified_at end,
    payment_requested_at = case when p_to = 'pago_solicitado' then now() else payment_requested_at end,
    proof_received_at = case when p_to = 'comprobante_recibido' then now() else proof_received_at end,
    released_at = case when p_to = 'liberado_produccion' then now() else released_at end,
    monto_pagado = case when p_to = 'liberado_produccion' then p_monto_pagado else monto_pagado end,
    prep_done_at = case when p_to = 'listo_despacho' then now() else prep_done_at end,
    client_notified_at = case when p_to = 'notificado_cliente' or (p_to = 'archivado' and client_notified_at is null) then now() else client_notified_at end,
    archived_at = case when p_to = 'archivado' then now() else archived_at end
  where id = p_pedido
  returning * into v_p;

  if v_from = 'en_correccion' and p_to = 'verificado_comercial' then
    update public.pedido_lineas set cantidad_real = null where pedido_id = p_pedido;
  end if;

  if p_to = 'liberado_produccion' then
    update public.pedido_comprobantes set resultado = 'aceptado', validado_por = auth.uid()
    where pedido_id = p_pedido and resultado = 'pendiente';
  end if;
  if v_from = 'comprobante_recibido' and p_to = 'pago_solicitado' then
    update public.pedido_comprobantes set resultado = 'rechazado', validado_por = auth.uid(), nota = coalesce(v_nota, nota)
    where pedido_id = p_pedido and resultado = 'pendiente';
  end if;

  insert into public.pedido_eventos (pedido_id, actor_id, actor_role, accion, from_status, to_status, detalle)
  values (p_pedido, auth.uid(), v_role, v_accion, v_from, p_to, v_nota);

  if p_to = 'pago_solicitado' then
    insert into public.pedido_eventos (pedido_id, actor_id, actor_role, accion, detalle)
    values (p_pedido, auth.uid(), v_role, 'mensaje_simulado', 'Mensaje simulado enviado al cliente: instrucciones de pago (cuenta / QR)');
  elsif p_to = 'notificado_cliente' or (p_to = 'archivado' and v_from = 'listo_despacho') then
    insert into public.pedido_eventos (pedido_id, actor_id, actor_role, accion, detalle)
    values (p_pedido, auth.uid(), v_role, 'mensaje_simulado', 'Mensaje simulado enviado al cliente: pedido listo para despacho');
  end if;

  return v_p;
end $$;
