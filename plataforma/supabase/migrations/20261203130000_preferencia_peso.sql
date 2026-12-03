-- Preferencia del cliente: peso real por debajo o por encima del nominal (instrucción al Carnicero).

do $$ begin
  create type public.preferencia_peso as enum ('por_debajo', 'por_encima');
exception when duplicate_object then null;
end $$;

alter table public.pedidos
  add column if not exists preferencia_peso public.preferencia_peso;

comment on column public.pedidos.preferencia_peso is
  'por_debajo = no pasarse del nominal; por_encima = puede superar el nominal al pesar';

create or replace function public.crear_pedido(
  p_origen public.pedido_origen,
  p_cliente jsonb,
  p_lineas jsonb,
  p_notas text default null,
  p_preferencia_peso public.preferencia_peso default null
)
returns public.pedidos language plpgsql security definer set search_path = public as $$
declare
  v_role public.app_role := public.current_app_role();
  v_p public.pedidos;
begin
  if v_role is null or v_role not in ('general','comercial') then
    raise exception 'Tu rol no puede crear pedidos' using errcode = '42501';
  end if;
  if coalesce(trim(p_cliente->>'cliente_nombre'), '') = '' then
    raise exception 'El nombre del cliente es obligatorio';
  end if;
  if jsonb_array_length(coalesce(p_lineas, '[]'::jsonb)) = 0 then
    raise exception 'El pedido debe tener al menos una línea';
  end if;
  insert into public.pedidos (
    origen, cliente_nombre, cliente_telefono, cliente_chat_id, cliente_direccion,
    cliente_barrio, cliente_ciudad, cliente_cedula, notas_comercial, preferencia_peso
  )
  values (
    p_origen, trim(p_cliente->>'cliente_nombre'), p_cliente->>'cliente_telefono', p_cliente->>'cliente_chat_id',
    p_cliente->>'cliente_direccion', p_cliente->>'cliente_barrio', p_cliente->>'cliente_ciudad', p_cliente->>'cliente_cedula',
    nullif(trim(coalesce(p_notas,'')), ''), p_preferencia_peso
  )
  returning * into v_p;
  perform public._insertar_lineas(v_p.id, p_lineas);
  perform public._recalcular_monto(v_p.id);
  insert into public.pedido_eventos (pedido_id, actor_id, actor_role, accion, to_status, detalle)
  values (v_p.id, auth.uid(), v_role, 'pedido_creado', 'capturado',
    case when p_origen = 'bot' then 'Pedido demo recibido por bot de WhatsApp (simulado)' else 'Pedido creado manualmente por comercial' end);
  select * into v_p from public.pedidos where id = v_p.id;
  return v_p;
end $$;

create or replace function public.actualizar_pedido(
  p_pedido uuid,
  p_cliente jsonb,
  p_lineas jsonb default null,
  p_notas_comercial text default null,
  p_preferencia_peso public.preferencia_peso default null
)
returns public.pedidos language plpgsql security definer set search_path = public as $$
declare
  v_role public.app_role := public.current_app_role();
  v_p public.pedidos;
begin
  if v_role is null or v_role not in ('general','comercial') then
    raise exception 'Tu rol no puede editar pedidos' using errcode = '42501';
  end if;
  select * into v_p from public.pedidos where id = p_pedido for update;
  if not found then raise exception 'Pedido no encontrado'; end if;
  if v_p.status not in ('capturado','en_correccion') then
    raise exception 'Solo se puede editar un pedido capturado o en corrección';
  end if;
  if coalesce(trim(p_cliente->>'cliente_nombre'), '') = '' then
    raise exception 'El nombre del cliente es obligatorio';
  end if;
  update public.pedidos set
    cliente_nombre = trim(p_cliente->>'cliente_nombre'),
    cliente_telefono = p_cliente->>'cliente_telefono',
    cliente_direccion = p_cliente->>'cliente_direccion',
    cliente_barrio = p_cliente->>'cliente_barrio',
    cliente_ciudad = p_cliente->>'cliente_ciudad',
    cliente_cedula = p_cliente->>'cliente_cedula',
    notas_comercial = nullif(trim(coalesce(p_notas_comercial, '')), ''),
    preferencia_peso = p_preferencia_peso,
    updated_at = now()
  where id = p_pedido;
  if p_lineas is not null then
    if jsonb_array_length(p_lineas) = 0 then
      raise exception 'El pedido debe tener al menos una línea';
    end if;
    delete from public.pedido_lineas where pedido_id = p_pedido;
    perform public._insertar_lineas(p_pedido, p_lineas);
    perform public._recalcular_monto(p_pedido);
  end if;
  insert into public.pedido_eventos (pedido_id, actor_id, actor_role, accion, detalle)
  values (p_pedido, auth.uid(), v_role, 'pedido_editado', 'Datos del cliente / líneas actualizados');
  select * into v_p from public.pedidos where id = p_pedido;
  return v_p;
end $$;
