-- =========================================================
-- =========================================================
-- 奶牛人工体况评分系统 - 三专家独立评分版
-- 支持：
-- 1. 管理员上传 / 批量上传 / 删除奶牛
-- 2. 三位专家独立登录评分
-- 3. 当前轮聚合展示：专家1/2/3、中位数、平均四舍五入到0.25、争议样本
-- 4. 争议样本发起复评（round+1）
--
-- 本文件可重复执行，已存在的表/列/约束不会重复创建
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
  expert_code text unique,
  expert_order int,
  created_at timestamptz not null default now(),
  constraint profiles_expert_order_chk check (expert_order is null or expert_order in (1,2,3))
);

create table if not exists public.cows (
  id uuid primary key default gen_random_uuid(),
  ear_tag text not null unique,
  display_name text,
  breed text,
  is_active boolean not null default true,
  current_round int not null default 1,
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
  round_no int not null default 1,
  score numeric(3,2) not null,
  notes text,
  created_at timestamptz not null default now(),
  constraint scores_cow_id_expert_id_round_no_key unique (cow_id, expert_id, round_no),
  constraint score_range_chk check (score >= 1.00 and score <= 5.00),
  constraint score_quarter_step_chk check (((score * 100)::int % 25) = 0)
);

-- =========================================================
-- 补偿迁移：兼容旧表缺少的列与约束
-- =========================================================

alter table public.profiles add column if not exists expert_code text unique;
alter table public.profiles add column if not exists expert_order int;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_expert_order_chk') then
    alter table public.profiles add constraint profiles_expert_order_chk check (expert_order is null or expert_order in (1,2,3));
  end if;
end $$;

alter table public.cows add column if not exists current_round int not null default 1;

alter table public.scores add column if not exists round_no int not null default 1;
do $$
begin
  if exists (select 1 from pg_constraint where conname = 'scores_cow_id_expert_id_key') then
    alter table public.scores drop constraint scores_cow_id_expert_id_key;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'scores_cow_id_expert_id_round_no_key') then
    alter table public.scores add constraint scores_cow_id_expert_id_round_no_key unique (cow_id, expert_id, round_no);
  end if;
end $$;

create index if not exists idx_cows_created_at on public.cows(created_at desc);
create index if not exists idx_cows_current_round on public.cows(current_round);
create index if not exists idx_cow_images_cow_id on public.cow_images(cow_id);
create index if not exists idx_scores_expert_id on public.scores(expert_id);
create index if not exists idx_scores_cow_id on public.scores(cow_id);
create index if not exists idx_scores_round_no on public.scores(round_no);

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

create or replace function public.current_expert_order()
returns int
language sql
stable
security definer
set search_path = public
as $$
  select expert_order from public.profiles where id = auth.uid();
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

-- 注意：Supabase 不允许直接 DELETE FROM storage.objects，storage 文件清理统一在应用层通过 Storage API 完成

-- 专家获取当前轮下一头未评分且四视角完整的奶牛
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

  if public.current_expert_order() is null then
    raise exception 'expert_order not set';
  end if;

  select jsonb_build_object(
    'cow_id', c.id,
    'ear_tag', c.ear_tag,
    'display_name', c.display_name,
    'breed', c.breed,
    'current_round', c.current_round,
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
    and (
      select count(distinct ci2.view_type)
      from public.cow_images ci2
      where ci2.cow_id = c.id
    ) = 4
    and not exists (
      select 1
      from public.scores s
      where s.cow_id = c.id
        and s.expert_id = auth.uid()
        and s.round_no = c.current_round
    )
  order by c.created_at asc
  limit 1;

  return result;
end;
$$;

-- 管理员发起下一轮复评
create or replace function public.promote_cow_to_next_round(target_cow_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'only admin can promote review round';
  end if;

  update public.cows
  set current_round = current_round + 1
  where id = target_cow_id;
end;
$$;

-- 管理员删除指定专家的评分
create or replace function public.delete_expert_score(p_cow_id uuid, p_expert_order int, p_round_no int)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_expert_id uuid;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'only admin can delete scores';
  end if;

  select id into v_expert_id
  from public.profiles
  where expert_order = p_expert_order and role = 'expert';

  if v_expert_id is null then
    raise exception 'expert not found for order %', p_expert_order;
  end if;

  delete from public.scores
  where cow_id = p_cow_id
    and expert_id = v_expert_id
    and round_no = p_round_no;
end;
$$;

-- 所有历史轮次聚合视图
create or replace view public.score_round_summary as
with score_base as (
  select
    c.id as cow_id,
    c.ear_tag,
    c.display_name,
    c.current_round,
    s.round_no,
    s.created_at,
    s.score,
    p.expert_order
  from public.cows c
  left join public.scores s
    on s.cow_id = c.id
  left join public.profiles p
    on p.id = s.expert_id
   and p.role = 'expert'
)
select
  cow_id,
  ear_tag,
  display_name,
  round_no,
  max(created_at) as latest_scored_at,

  max(score) filter (where expert_order = 1) as expert1_score,
  max(score) filter (where expert_order = 2) as expert2_score,
  max(score) filter (where expert_order = 3) as expert3_score,

  case
    when count(score) filter (where expert_order in (1,2,3)) = 3 then
      (
        select percentile_disc(0.5) within group (order by v)
        from unnest(array[
          max(score) filter (where expert_order = 1),
          max(score) filter (where expert_order = 2),
          max(score) filter (where expert_order = 3)
        ]) as v
      )
    else null
  end as median_score,

  case
    when count(score) filter (where expert_order in (1,2,3)) = 3 then
      round(
        (
          (
            coalesce(max(score) filter (where expert_order = 1), 0) +
            coalesce(max(score) filter (where expert_order = 2), 0) +
            coalesce(max(score) filter (where expert_order = 3), 0)
          ) / 3.0
        ) / 0.25
      ) * 0.25
    else null
  end as rounded_avg_score,

  case
    when count(score) filter (where expert_order in (1,2,3)) = 3 then
      (
        greatest(
          max(score) filter (where expert_order = 1),
          max(score) filter (where expert_order = 2),
          max(score) filter (where expert_order = 3)
        ) -
        least(
          max(score) filter (where expert_order = 1),
          max(score) filter (where expert_order = 2),
          max(score) filter (where expert_order = 3)
        )
      ) > 0.5
    else false
  end as is_disputed

from score_base
where round_no is not null
group by cow_id, ear_tag, display_name, round_no;

-- 当前轮聚合视图：管理员主结果页直接看这个
create or replace view public.current_round_score_summary as
select s.*
from public.score_round_summary s
join public.cows c
  on c.id = s.cow_id
 and c.current_round = s.round_no;

grant usage on schema public to anon, authenticated;

grant select, insert, update on public.profiles to authenticated;

grant select on public.cows to authenticated;
grant insert, update, delete on public.cows to authenticated;

grant select on public.cow_images to authenticated;
grant insert, update, delete on public.cow_images to authenticated;

grant select, insert on public.scores to authenticated;

grant select on public.score_round_summary to authenticated;
grant select on public.current_round_score_summary to authenticated;

grant execute on function public.get_next_cow_for_expert() to authenticated;
grant execute on function public.promote_cow_to_next_round(uuid) to authenticated;
grant execute on function public.delete_expert_score(uuid, int, int) to authenticated;
grant execute on function public.current_user_role() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.current_expert_order() to authenticated;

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
  (expert_id = auth.uid() and public.current_user_role() = 'expert' and public.current_expert_order() in (1,2,3))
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