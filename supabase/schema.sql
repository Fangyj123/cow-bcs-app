
-- =========================================================
-- 奶牛人工体况评分系统 - Supabase SQL
-- =========================================================

create extension if not exists pgcrypto;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'user_role') then
    create type public.user_role as enum ('admin', 'expert');
  end if;

  if not exists (select 1 from pg_type where typname = 'image_view_type') then
    create type public.image_view_type as enum ('left', 'right', 'top', 'rear_top');
  end if;
end $$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique,
  full_name text,
  role public.user_role not null default 'expert',
  created_at timestamptz not null default now()
);

create table if not exists public.cows (
  id uuid primary key default gen_random_uuid(),
  ear_tag text not null unique,
  display_name text,
  breed text,
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.cow_images (
  id uuid primary key default gen_random_uuid(),
  cow_id uuid not null references public.cows(id) on delete cascade,
  view_type public.image_view_type not null,
  storage_path text not null,
  uploaded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (cow_id, view_type)
);

create table if not exists public.scores (
  id uuid primary key default gen_random_uuid(),
  cow_id uuid not null references public.cows(id) on delete cascade,
  expert_id uuid not null references public.profiles(id) on delete cascade,
  score numeric(3,2) not null,
  notes text,
  created_at timestamptz not null default now(),
  unique (cow_id, expert_id),
  constraint score_range_chk check (score >= 1.00 and score <= 5.00),
  constraint score_quarter_step_chk check (((score * 100)::int % 25) = 0)
);

create index if not exists idx_cows_created_at on public.cows(created_at desc);
create index if not exists idx_cow_images_cow_id on public.cow_images(cow_id);
create index if not exists idx_scores_expert_id on public.scores(expert_id);
create index if not exists idx_scores_cow_id on public.scores(cow_id);

alter table public.profiles enable row level security;
alter table public.cows enable row level security;
alter table public.cow_images enable row level security;
alter table public.scores enable row level security;

create or replace function public.current_user_role()
returns public.user_role
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select role = 'admin' from public.profiles where id = auth.uid()), false);
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    'expert'
  )
  on conflict (id) do update
  set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

-- RPC：获取当前专家下一头未评分奶牛
create or replace function public.get_next_cow_for_expert()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  if public.current_user_role() <> 'expert' then
    raise exception 'only expert can fetch next cow';
  end if;

  select jsonb_build_object(
    'cow_id', c.id,
    'ear_tag', c.ear_tag,
    'display_name', c.display_name,
    'breed', c.breed,
    'images',
      coalesce(
        (
          select jsonb_agg(
            jsonb_build_object(
              'id', ci.id,
              'view_type', ci.view_type,
              'storage_path', ci.storage_path
            )
            order by ci.view_type
          )
          from public.cow_images ci
          where ci.cow_id = c.id
        ),
        '[]'::jsonb
      )
  )
  into result
  from public.cows c
  where c.is_active = true
    and exists (
      select 1 from public.cow_images ci2 where ci2.cow_id = c.id
    )
    and not exists (
      select 1
      from public.scores s
      where s.cow_id = c.id
        and s.expert_id = auth.uid()
    )
  order by c.created_at asc
  limit 1;

  return result;
end;
$$;

grant usage on schema public to anon, authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select on public.cows to authenticated;
grant insert, update, delete on public.cows to authenticated;
grant select on public.cow_images to authenticated;
grant insert, update, delete on public.cow_images to authenticated;
grant select, insert on public.scores to authenticated;
grant execute on function public.get_next_cow_for_expert() to authenticated;
grant execute on function public.current_user_role() to authenticated;
grant execute on function public.is_admin() to authenticated;

drop policy if exists "profiles_select_self_or_admin" on public.profiles;
create policy "profiles_select_self_or_admin"
on public.profiles
for select
to authenticated
using (id = auth.uid() or public.is_admin());

drop policy if exists "profiles_update_self_or_admin" on public.profiles;
create policy "profiles_update_self_or_admin"
on public.profiles
for update
to authenticated
using (id = auth.uid() or public.is_admin())
with check (id = auth.uid() or public.is_admin());

drop policy if exists "profiles_insert_self" on public.profiles;
create policy "profiles_insert_self"
on public.profiles
for insert
to authenticated
with check (id = auth.uid() or public.is_admin());

drop policy if exists "cows_select_authenticated" on public.cows;
create policy "cows_select_authenticated"
on public.cows
for select
to authenticated
using (true);

drop policy if exists "cows_admin_write" on public.cows;
create policy "cows_admin_write"
on public.cows
for all
to authenticated
using (public.is_admin())
with check (public.is_admin());

drop policy if exists "cow_images_select_authenticated" on public.cow_images;
create policy "cow_images_select_authenticated"
on public.cow_images
for select
to authenticated
using (true);

drop policy if exists "cow_images_admin_write" on public.cow_images;
create policy "cow_images_admin_write"
on public.cow_images
for all
to authenticated
using (public.is_admin())
with check (public.is_admin());

drop policy if exists "scores_select_self_or_admin" on public.scores;
create policy "scores_select_self_or_admin"
on public.scores
for select
to authenticated
using (expert_id = auth.uid() or public.is_admin());

drop policy if exists "scores_insert_expert_self_or_admin" on public.scores;
create policy "scores_insert_expert_self_or_admin"
on public.scores
for insert
to authenticated
with check (
  (expert_id = auth.uid() and public.current_user_role() = 'expert')
  or public.is_admin()
);

insert into storage.buckets (id, name, public)
values ('cow-images', 'cow-images', false)
on conflict (id) do nothing;

drop policy if exists "storage_select_authenticated_cow_images" on storage.objects;
create policy "storage_select_authenticated_cow_images"
on storage.objects
for select
to authenticated
using (bucket_id = 'cow-images');

drop policy if exists "storage_admin_insert_cow_images" on storage.objects;
create policy "storage_admin_insert_cow_images"
on storage.objects
for insert
to authenticated
with check (bucket_id = 'cow-images' and public.is_admin());

drop policy if exists "storage_admin_update_cow_images" on storage.objects;
create policy "storage_admin_update_cow_images"
on storage.objects
for update
to authenticated
using (bucket_id = 'cow-images' and public.is_admin())
with check (bucket_id = 'cow-images' and public.is_admin());

drop policy if exists "storage_admin_delete_cow_images" on storage.objects;
create policy "storage_admin_delete_cow_images"
on storage.objects
for delete
to authenticated
using (bucket_id = 'cow-images' and public.is_admin());
