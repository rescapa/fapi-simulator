-- Simulador FAPI 2.0 Perú · esquema del banco en la nube.
-- Pegar entero en Supabase → SQL Editor → Run. Se puede ejecutar varias veces.
--
-- Modelo de seguridad:
--   · Solo la Edge Function «banco» (service role) lee y escribe los mundos. El navegador no tiene
--     ningún permiso sobre «mundos»: todo pasa por la función, que comprueba quién es el propietario.
--   · El navegador solo puede LEER las «acciones» de sus propios mundos, para recibirlas por Realtime
--     (por ejemplo, la firma de Jorge desde otro móvil).
--   · Usuarios anónimos (con Turnstile). Los mundos sin uso se borran a los 7 días y los anónimos a los 14.

-- ---------- Tablas ----------
create table if not exists public.mundos (
  id uuid primary key default gen_random_uuid(),
  propietario uuid not null references auth.users (id) on delete cascade,
  config jsonb not null,
  estado jsonb not null,
  version integer not null default 0,
  invitacion text,
  invitacion_sesion text,
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create index if not exists mundos_propietario_idx on public.mundos (propietario, actualizado desc);

create table if not exists public.acciones (
  id bigint generated always as identity primary key,
  mundo uuid not null references public.mundos (id) on delete cascade,
  propietario uuid not null references auth.users (id) on delete cascade,
  dispositivo text not null,
  op text not null,
  resultado jsonb,
  entradas jsonb not null default '[]'::jsonb,
  creado timestamptz not null default now()
);
create index if not exists acciones_mundo_idx on public.acciones (mundo);
create index if not exists acciones_propietario_idx on public.acciones (propietario);

-- ---------- Permisos (la API no los concede automáticamente en este proyecto) ----------
revoke all on public.mundos, public.acciones from anon, authenticated;
grant all on public.mundos, public.acciones to service_role;
grant usage, select on all sequences in schema public to service_role;
grant select on public.acciones to authenticated;

-- ---------- RLS ----------
alter table public.mundos enable row level security;
alter table public.acciones enable row level security;

drop policy if exists "lee las acciones de sus mundos" on public.acciones;
create policy "lee las acciones de sus mundos" on public.acciones
  for select to authenticated
  using (propietario = (select auth.uid()));

-- ---------- Realtime ----------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'acciones'
  ) then
    alter publication supabase_realtime add table public.acciones;
  end if;
end $$;

-- ---------- Limpieza periódica ----------
create extension if not exists pg_cron;

select cron.schedule('fapi-limpiar-mundos', '15 * * * *',
  $$delete from public.mundos where actualizado < now() - interval '7 days'$$);

select cron.schedule('fapi-limpiar-anonimos', '30 3 * * *',
  $$delete from auth.users where is_anonymous and created_at < now() - interval '14 days'$$);
