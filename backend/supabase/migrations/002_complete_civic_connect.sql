-- ============================================================================
-- Civic Connect: Complete Accountable Civic Grievance Resolution Schema
-- Migration 002 (Non-destructive upgrade on top of 001_initial_schema.sql)
-- Safe to run in Supabase SQL Editor. Preserves all existing records.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Departments: enrich existing table & ensure all 6 departments exist
-- ----------------------------------------------------------------------------
alter table public.departments
  add column if not exists code text,
  add column if not exists description text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'departments_code_key' and conrelid = 'public.departments'::regclass
  ) then
    alter table public.departments add constraint departments_code_key unique (code);
  end if;
end $$;

insert into public.departments(name, code, description) values
  ('Roads Department', 'ROADS', 'Potholes, damaged pavements, road resurfacing, and footpaths'),
  ('Sanitation Department', 'SANITATION', 'Garbage collection, solid waste management, and street sweeping'),
  ('Drainage Department', 'DRAINAGE', 'Stormwater drains, clogged gutters, and sewage overflow'),
  ('Electrical Department', 'ELECTRICAL', 'Streetlights, faulty poles, exposed wiring, and public lighting'),
  ('Water Supply Department', 'WATER', 'Pipe leaks, contaminated supply, and water shortage'),
  ('Other Civic Services', 'OTHER', 'Public parks, stray hazards, noise, and other municipal issues')
on conflict (name) do update
  set code = coalesce(public.departments.code, excluded.code),
      description = coalesce(public.departments.description, excluded.description);

-- Category-to-department automatic resolver
create or replace function public.resolve_department_id(p_category text)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.departments
  where name = case
    when lower(trim(coalesce(p_category, ''))) ~ '(road|pothole)' then 'Roads Department'
    when lower(trim(coalesce(p_category, ''))) ~ '(garbage|waste|sanitation|trash)' then 'Sanitation Department'
    when lower(trim(coalesce(p_category, ''))) ~ '(drain|sewage|gutter)' then 'Drainage Department'
    when lower(trim(coalesce(p_category, ''))) ~ '(street\s*light|electric|lamp|light)' then 'Electrical Department'
    when lower(trim(coalesce(p_category, ''))) ~ '(water|pipe)' then 'Water Supply Department'
    else 'Other Civic Services'
  end
  limit 1;
$$;

-- ----------------------------------------------------------------------------
-- 2. Government User Profiles (linked to Supabase Auth users)
-- ----------------------------------------------------------------------------
create table if not exists public.government_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null check (char_length(trim(full_name)) >= 2),
  role text not null check (role in ('admin', 'officer')),
  department_id uuid references public.departments(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint officer_requires_department check (role = 'admin' or department_id is not null)
);

create index if not exists government_profiles_role_idx on public.government_profiles(role);
create index if not exists government_profiles_dept_idx on public.government_profiles(department_id);

-- Security-definer helpers for RLS (prevents recursive policy evaluation)
create or replace function public.is_gov_official()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.government_profiles gp
    where gp.id = auth.uid() and gp.is_active = true
  );
$$;

create or replace function public.is_gov_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.government_profiles gp
    where gp.id = auth.uid() and gp.is_active = true and gp.role = 'admin'
  );
$$;

create or replace function public.current_gov_department_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select gp.department_id from public.government_profiles gp
  where gp.id = auth.uid() and gp.is_active = true
  limit 1;
$$;

-- ----------------------------------------------------------------------------
-- 3. Complaints table enhancements (preserving all existing rows & columns)
-- ----------------------------------------------------------------------------
alter table public.complaints
  add column if not exists priority text not null default 'Medium',
  add column if not exists resolution_deadline timestamptz,
  add column if not exists rejection_reason text,
  add column if not exists resolution_note text,
  add column if not exists resolution_image_path text,
  add column if not exists resolved_at timestamptz,
  add column if not exists verified_by uuid references public.government_profiles(id) on delete set null,
  add column if not exists verified_at timestamptz,
  add column if not exists assigned_by uuid references public.government_profiles(id) on delete set null,
  add column if not exists assigned_at timestamptz,
  add column if not exists duplicate_of_id uuid references public.complaints(id) on delete set null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'complaints_priority_check' and conrelid = 'public.complaints'::regclass
  ) then
    alter table public.complaints
      add constraint complaints_priority_check check (priority in ('Low', 'Medium', 'High', 'Critical'));
  end if;
end $$;

create index if not exists complaints_department_idx on public.complaints(department_id);
create index if not exists complaints_priority_idx on public.complaints(priority);
create index if not exists complaints_complaint_id_idx on public.complaints(complaint_id);

-- Backfill department_id for any legacy complaints that had NULL department_id
update public.complaints
set department_id = public.resolve_department_id(category)
where department_id is null;

-- Automatic updated_at timestamp trigger
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_complaints_updated_at on public.complaints;
create trigger trg_complaints_updated_at
  before update on public.complaints
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_gov_profiles_updated_at on public.government_profiles;
create trigger trg_gov_profiles_updated_at
  before update on public.government_profiles
  for each row execute function public.touch_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Complaint Assignments, Status History & Evidence tables
-- ----------------------------------------------------------------------------
create table if not exists public.complaint_assignments (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references public.complaints(id) on delete cascade,
  department_id uuid not null references public.departments(id),
  assigned_by uuid references public.government_profiles(id) on delete set null,
  assigned_by_name text not null default 'Auto-Assignment System',
  assignment_type text not null default 'auto' check (assignment_type in ('auto', 'manual')),
  note text,
  created_at timestamptz not null default now()
);

create index if not exists complaint_assignments_cid_idx
  on public.complaint_assignments(complaint_id, created_at desc);

create table if not exists public.complaint_status_history (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references public.complaints(id) on delete cascade,
  status text not null,
  note text,
  updated_by uuid references public.government_profiles(id) on delete set null,
  updated_by_name text not null default 'System',
  updated_by_role text not null default 'system',
  created_at timestamptz not null default now()
);

create index if not exists complaint_status_history_cid_idx
  on public.complaint_status_history(complaint_id, created_at asc);

-- Migrate any existing rows from starter complaint_updates into complaint_status_history
insert into public.complaint_status_history(id, complaint_id, status, note, updated_by_name, updated_by_role, created_at)
select cu.id, cu.complaint_id, cu.status, cu.note, 'System', 'system', cu.created_at
from public.complaint_updates cu
on conflict (id) do nothing;

create table if not exists public.complaint_evidence (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references public.complaints(id) on delete cascade,
  evidence_type text not null check (evidence_type in ('citizen', 'investigation', 'resolution')),
  file_path text not null,
  caption text,
  uploaded_by uuid references public.government_profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists complaint_evidence_cid_idx
  on public.complaint_evidence(complaint_id, created_at asc);

-- Backfill existing citizen image_path records into complaint_evidence
insert into public.complaint_evidence(complaint_id, evidence_type, file_path, caption, created_at)
select c.id, 'citizen', c.image_path, 'Citizen initial photo evidence', c.created_at
from public.complaints c
where c.image_path is not null
  and not exists (
    select 1 from public.complaint_evidence ce
    where ce.complaint_id = c.id and ce.file_path = c.image_path
  );

-- ----------------------------------------------------------------------------
-- 5. Citizen Feedback: enforce one feedback per complaint
-- ----------------------------------------------------------------------------
-- Safely deduplicate if any duplicate rows were created during early testing
delete from public.complaint_feedback a
using public.complaint_feedback b
where a.complaint_id = b.complaint_id
  and a.created_at > b.created_at;

create unique index if not exists complaint_feedback_unique_complaint_idx
  on public.complaint_feedback(complaint_id);

-- ----------------------------------------------------------------------------
-- 6. Row Level Security (RLS) & Table Privileges
-- ----------------------------------------------------------------------------
alter table public.departments enable row level security;
alter table public.government_profiles enable row level security;
alter table public.complaints enable row level security;
alter table public.complaint_assignments enable row level security;
alter table public.complaint_status_history enable row level security;
alter table public.complaint_updates enable row level security;
alter table public.complaint_evidence enable row level security;
alter table public.complaint_feedback enable row level security;

-- Revoke anon direct table access (anon uses restricted SECURITY DEFINER RPCs only)
revoke all on public.departments, public.government_profiles, public.complaints,
  public.complaint_assignments, public.complaint_status_history,
  public.complaint_updates, public.complaint_evidence, public.complaint_feedback
  from anon, public;

-- Grant authenticated users table permissions (bounded strictly by RLS policies below)
grant usage on schema public to anon, authenticated;
grant select on public.departments, public.government_profiles, public.complaints,
  public.complaint_assignments, public.complaint_status_history,
  public.complaint_updates, public.complaint_evidence, public.complaint_feedback
  to authenticated;

-- Policies: departments
drop policy if exists "Officials can view departments" on public.departments;
create policy "Officials can view departments"
  on public.departments for select to authenticated
  using (public.is_gov_official());

-- Policies: government_profiles
drop policy if exists "Officials can view own profile or admin views all" on public.government_profiles;
create policy "Officials can view own profile or admin views all"
  on public.government_profiles for select to authenticated
  using (id = auth.uid() or public.is_gov_admin());

-- Policies: complaints
drop policy if exists "Admin sees all complaints; officer sees department complaints" on public.complaints;
create policy "Admin sees all complaints; officer sees department complaints"
  on public.complaints for select to authenticated
  using (
    public.is_gov_admin()
    or (public.is_gov_official() and department_id = public.current_gov_department_id())
  );

-- Policies: complaint_assignments
drop policy if exists "Officials view assignments for accessible complaints" on public.complaint_assignments;
create policy "Officials view assignments for accessible complaints"
  on public.complaint_assignments for select to authenticated
  using (
    public.is_gov_admin()
    or (
      public.is_gov_official()
      and exists (
        select 1 from public.complaints c
        where c.id = complaint_assignments.complaint_id
          and c.department_id = public.current_gov_department_id()
      )
    )
  );

-- Policies: complaint_status_history
drop policy if exists "Officials view history for accessible complaints" on public.complaint_status_history;
create policy "Officials view history for accessible complaints"
  on public.complaint_status_history for select to authenticated
  using (
    public.is_gov_admin()
    or (
      public.is_gov_official()
      and exists (
        select 1 from public.complaints c
        where c.id = complaint_status_history.complaint_id
          and c.department_id = public.current_gov_department_id()
      )
    )
  );

-- Policies: complaint_evidence
drop policy if exists "Officials view evidence for accessible complaints" on public.complaint_evidence;
create policy "Officials view evidence for accessible complaints"
  on public.complaint_evidence for select to authenticated
  using (
    public.is_gov_admin()
    or (
      public.is_gov_official()
      and exists (
        select 1 from public.complaints c
        where c.id = complaint_evidence.complaint_id
          and c.department_id = public.current_gov_department_id()
      )
    )
  );

-- Policies: complaint_feedback
drop policy if exists "Officials view feedback for accessible complaints" on public.complaint_feedback;
create policy "Officials view feedback for accessible complaints"
  on public.complaint_feedback for select to authenticated
  using (
    public.is_gov_admin()
    or (
      public.is_gov_official()
      and exists (
        select 1 from public.complaints c
        where c.id = complaint_feedback.complaint_id
          and c.department_id = public.current_gov_department_id()
      )
    )
  );

-- ----------------------------------------------------------------------------
-- 7. Public Citizen RPCs (Accessible without login)
-- ----------------------------------------------------------------------------

-- 7a. Submit complaint with automatic department assignment & audit trail
create or replace function public.submit_complaint(
  p_category text,
  p_description text,
  p_address text,
  p_lat double precision,
  p_lng double precision,
  p_image_path text default null
)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  new_id uuid;
  public_id text;
  dept_id uuid;
  dept_name text;
begin
  if p_category is null or length(trim(p_category)) = 0 or length(p_category) > 100 then
    raise exception 'Choose a valid complaint category';
  end if;
  if p_description is null or length(trim(p_description)) < 5 or length(p_description) > 2000 then
    raise exception 'Description must be between 5 and 2000 characters';
  end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Valid GPS coordinates are required';
  end if;
  if p_image_path is not null and (p_image_path like '/%' or p_image_path like '%..%') then
    raise exception 'Invalid image path';
  end if;

  public_id := public.make_complaint_id();
  dept_id := public.resolve_department_id(p_category);
  select name into dept_name from public.departments where id = dept_id;

  insert into public.complaints(
    complaint_id, category, description, address, latitude, longitude,
    image_path, status, department_id, assigned_at
  )
  values (
    public_id, trim(p_category), trim(p_description), nullif(trim(coalesce(p_address, '')), ''),
    p_lat, p_lng, p_image_path, 'Submitted', dept_id, now()
  )
  returning id into new_id;

  if dept_id is not null then
    insert into public.complaint_assignments(complaint_id, department_id, assigned_by_name, assignment_type, note)
    values (new_id, dept_id, 'Auto-Assignment System', 'auto', 'Automatically assigned based on category: ' || trim(p_category));
  end if;

  insert into public.complaint_updates(complaint_id, status, note)
  values (new_id, 'Submitted', 'Complaint received and routed to ' || coalesce(dept_name, 'General Services'));

  insert into public.complaint_status_history(complaint_id, status, note, updated_by_name, updated_by_role)
  values (new_id, 'Submitted', 'Complaint received and routed to ' || coalesce(dept_name, 'General Services'), 'Citizen Portal', 'system');

  if p_image_path is not null then
    insert into public.complaint_evidence(complaint_id, evidence_type, file_path, caption)
    values (new_id, 'citizen', p_image_path, 'Citizen uploaded evidence');
  end if;

  return public_id;
end;
$$;

-- 7b. Legacy-compatible track_complaint
create or replace function public.track_complaint(p_complaint_id text)
returns table(complaint_id text, category text, status text, department_name text, created_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select c.complaint_id, c.category, c.status, d.name, c.created_at
  from public.complaints c
  left join public.departments d on d.id = c.department_id
  where c.complaint_id = upper(trim(p_complaint_id))
  limit 1;
$$;

-- 7c. Full public tracking details (exposes NO private citizen info/description/coordinates)
create or replace function public.track_complaint_details(p_complaint_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  comp record;
  history_json jsonb;
  feedback_json jsonb;
begin
  select
    c.id,
    c.complaint_id,
    c.category,
    c.status,
    c.priority,
    d.name as department_name,
    c.created_at,
    c.updated_at,
    c.resolution_deadline,
    c.resolved_at,
    c.rejection_reason,
    c.resolution_note,
    c.resolution_image_path
  into comp
  from public.complaints c
  left join public.departments d on d.id = c.department_id
  where c.complaint_id = upper(trim(coalesce(p_complaint_id, '')))
  limit 1;

  if comp is null then
    return null;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'status', h.status,
    'note', h.note,
    'updated_by_name', h.updated_by_name,
    'updated_by_role', h.updated_by_role,
    'created_at', h.created_at
  ) order by h.created_at asc), '[]'::jsonb)
  into history_json
  from public.complaint_status_history h
  where h.complaint_id = comp.id;

  select jsonb_build_object(
    'rating', f.rating,
    'comment', f.comment,
    'created_at', f.created_at
  )
  into feedback_json
  from public.complaint_feedback f
  where f.complaint_id = comp.id
  limit 1;

  return jsonb_build_object(
    'complaint_id', comp.complaint_id,
    'category', comp.category,
    'status', comp.status,
    'priority', comp.priority,
    'department_name', comp.department_name,
    'created_at', comp.created_at,
    'updated_at', comp.updated_at,
    'resolution_deadline', comp.resolution_deadline,
    'resolved_at', comp.resolved_at,
    'rejection_reason', case when comp.status = 'Rejected' then comp.rejection_reason else null end,
    'resolution_note', case when comp.status in ('Resolved', 'Closed') then comp.resolution_note else null end,
    'resolution_image_path', case when comp.status in ('Resolved', 'Closed') then comp.resolution_image_path else null end,
    'history', history_json,
    'feedback', feedback_json
  );
end;
$$;

-- 7d. Public map complaints (no private citizen info, only category/status/coords)
create or replace function public.get_public_map_complaints()
returns table(
  complaint_id text,
  category text,
  status text,
  department_name text,
  latitude double precision,
  longitude double precision,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    c.complaint_id,
    c.category,
    c.status,
    d.name as department_name,
    c.latitude,
    c.longitude,
    c.created_at
  from public.complaints c
  left join public.departments d on d.id = c.department_id
  order by c.created_at desc
  limit 500;
$$;

-- 7e. Public statistics for Home Page
create or replace function public.get_public_stats()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with counts as (
    select
      count(*)::int as total_complaints,
      count(*) filter (where status in ('Submitted', 'Under Verification', 'Verified', 'Assigned'))::int as pending_complaints,
      count(*) filter (where status = 'In Progress')::int as in_progress_complaints,
      count(*) filter (where status in ('Resolved', 'Closed'))::int as resolved_complaints,
      count(*) filter (where status = 'Rejected')::int as rejected_complaints
    from public.complaints
  ),
  cat_counts as (
    select coalesce(jsonb_agg(jsonb_build_object('category', category, 'count', cnt) order by cnt desc), '[]'::jsonb) as items
    from (
      select category, count(*)::int as cnt
      from public.complaints
      group by category
    ) s
  )
  select jsonb_build_object(
    'total_complaints', counts.total_complaints,
    'pending_complaints', counts.pending_complaints,
    'in_progress_complaints', counts.in_progress_complaints,
    'resolved_complaints', counts.resolved_complaints,
    'rejected_complaints', counts.rejected_complaints,
    'by_category', cat_counts.items
  )
  from counts, cat_counts;
$$;

-- 7f. Citizen feedback (once only, only after resolution)
create or replace function public.submit_feedback(
  p_complaint_id text,
  p_rating int,
  p_comment text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  target_id uuid;
  target_status text;
  existing_fb uuid;
begin
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'Rating must be between 1 and 5';
  end if;

  select id, status into target_id, target_status
  from public.complaints
  where complaint_id = upper(trim(coalesce(p_complaint_id, '')));

  if target_id is null then
    raise exception 'Complaint not found';
  end if;

  if target_status not in ('Resolved', 'Closed') then
    raise exception 'Feedback can only be submitted after the complaint is resolved';
  end if;

  select id into existing_fb from public.complaint_feedback where complaint_id = target_id;
  if existing_fb is not null then
    raise exception 'Feedback has already been submitted for this complaint';
  end if;

  insert into public.complaint_feedback(complaint_id, rating, comment)
  values (target_id, p_rating, nullif(left(trim(coalesce(p_comment, '')), 1000), ''));

  return true;
end;
$$;

-- ----------------------------------------------------------------------------
-- 8. Government Portal RPCs (Authenticated Active Officials Only)
-- ----------------------------------------------------------------------------

-- 8a. Get current logged-in official's profile
create or replace function public.get_my_gov_profile()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', gp.id,
    'email', gp.email,
    'full_name', gp.full_name,
    'role', gp.role,
    'department_id', gp.department_id,
    'department_name', d.name,
    'is_active', gp.is_active
  )
  from public.government_profiles gp
  left join public.departments d on d.id = gp.department_id
  where gp.id = auth.uid()
  limit 1;
$$;

-- 8b. Find possible duplicate complaints (same category within ~350m in last 30 days)
create or replace function public.find_duplicate_complaints(p_complaint_uuid uuid)
returns table(
  id uuid,
  complaint_id text,
  category text,
  status text,
  description text,
  distance_meters double precision,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  src record;
begin
  if not public.is_gov_official() then
    raise exception 'Unauthorized';
  end if;

  select * into src from public.complaints where complaints.id = p_complaint_uuid;
  if src is null then
    return;
  end if;

  return query
  select
    c.id,
    c.complaint_id,
    c.category,
    c.status,
    c.description,
    (
      6371000 * 2 * asin(sqrt(
        power(sin(radians(c.latitude - src.latitude) / 2), 2) +
        cos(radians(src.latitude)) * cos(radians(c.latitude)) *
        power(sin(radians(c.longitude - src.longitude) / 2), 2)
      ))
    ) as distance_meters,
    c.created_at
  from public.complaints c
  where c.id <> src.id
    and c.category = src.category
    and c.status <> 'Rejected'
    and c.created_at >= src.created_at - interval '30 days'
    and (
      6371000 * 2 * asin(sqrt(
        power(sin(radians(c.latitude - src.latitude) / 2), 2) +
        cos(radians(src.latitude)) * cos(radians(c.latitude)) *
        power(sin(radians(c.longitude - src.longitude) / 2), 2)
      ))
    ) <= 350
  order by distance_meters asc
  limit 10;
end;
$$;

-- 8c. Administrator complaint action (verify, reject, assign dept, priority, deadline, duplicate)
create or replace function public.admin_update_complaint(
  p_complaint_uuid uuid,
  p_status text default null,
  p_department_id uuid default null,
  p_priority text default null,
  p_resolution_deadline timestamptz default null,
  p_rejection_reason text default null,
  p_duplicate_of_id uuid default null,
  p_note text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  actor record;
  existing record;
  new_status text;
  new_dept uuid;
  dept_name text;
  history_note text;
begin
  select * into actor from public.government_profiles
  where id = auth.uid() and is_active = true and role = 'admin';
  if actor is null then
    raise exception 'Administrator privileges required';
  end if;

  select * into existing from public.complaints where id = p_complaint_uuid;
  if existing is null then
    raise exception 'Complaint not found';
  end if;

  new_status := coalesce(nullif(trim(p_status), ''), existing.status);
  if new_status not in ('Submitted','Under Verification','Verified','Assigned','In Progress','Resolved','Rejected') then
    raise exception 'Invalid status: %', new_status;
  end if;

  if new_status = 'Rejected' and length(trim(coalesce(p_rejection_reason, existing.rejection_reason, ''))) < 3 then
    raise exception 'A rejection reason is required when rejecting a complaint';
  end if;

  if p_priority is not null and p_priority not in ('Low','Medium','High','Critical') then
    raise exception 'Invalid priority';
  end if;

  new_dept := coalesce(p_department_id, existing.department_id);

  update public.complaints
  set
    status = new_status,
    department_id = new_dept,
    priority = coalesce(p_priority, priority),
    resolution_deadline = coalesce(p_resolution_deadline, resolution_deadline),
    rejection_reason = case when new_status = 'Rejected' then trim(coalesce(p_rejection_reason, rejection_reason)) else rejection_reason end,
    duplicate_of_id = coalesce(p_duplicate_of_id, duplicate_of_id),
    verified_by = case when new_status = 'Verified' and verified_by is null then actor.id else verified_by end,
    verified_at = case when new_status = 'Verified' and verified_at is null then now() else verified_at end,
    assigned_by = case when p_department_id is distinct from existing.department_id or new_status = 'Assigned' then actor.id else assigned_by end,
    assigned_at = case when p_department_id is distinct from existing.department_id or new_status = 'Assigned' then now() else assigned_at end,
    resolved_at = case when new_status = 'Resolved' and resolved_at is null then now() else resolved_at end
  where id = p_complaint_uuid;

  if p_department_id is not null and p_department_id is distinct from existing.department_id then
    select name into dept_name from public.departments where id = p_department_id;
    insert into public.complaint_assignments(complaint_id, department_id, assigned_by, assigned_by_name, assignment_type, note)
    values (p_complaint_uuid, p_department_id, actor.id, actor.full_name, 'manual', coalesce(nullif(trim(p_note), ''), 'Manually reassigned to ' || coalesce(dept_name, 'department')));
  end if;

  history_note := coalesce(nullif(trim(p_note), ''), case
    when new_status = 'Rejected' then 'Rejected: ' || trim(coalesce(p_rejection_reason, ''))
    when p_department_id is not null and p_department_id is distinct from existing.department_id then 'Assigned to ' || coalesce(dept_name, 'department')
    else 'Updated by administrator (' || new_status || ')'
  end);

  insert into public.complaint_status_history(complaint_id, status, note, updated_by, updated_by_name, updated_by_role)
  values (p_complaint_uuid, new_status, history_note, actor.id, actor.full_name, actor.role);

  insert into public.complaint_updates(complaint_id, status, note)
  values (p_complaint_uuid, new_status, history_note);

  return true;
end;
$$;

-- 8d. Department officer (or admin) progress & resolution update
create or replace function public.officer_update_complaint(
  p_complaint_uuid uuid,
  p_status text,
  p_note text,
  p_resolution_image_path text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  actor record;
  existing record;
  clean_note text;
begin
  select * into actor from public.government_profiles
  where id = auth.uid() and is_active = true;
  if actor is null then
    raise exception 'Government official authorization required';
  end if;

  select * into existing from public.complaints where id = p_complaint_uuid;
  if existing is null then
    raise exception 'Complaint not found';
  end if;

  if actor.role <> 'admin' and existing.department_id is distinct from actor.department_id then
    raise exception 'You can only update complaints assigned to your department';
  end if;

  if p_status not in ('Under Verification','Verified','Assigned','In Progress','Resolved') then
    raise exception 'Invalid status transition for department officer';
  end if;

  clean_note := nullif(trim(coalesce(p_note, '')), '');
  if p_status = 'Resolved' and (clean_note is null or length(clean_note) < 5) then
    raise exception 'Please provide resolution details (at least 5 characters) before marking as Resolved';
  end if;

  update public.complaints
  set
    status = p_status,
    resolution_note = case when p_status = 'Resolved' then clean_note else resolution_note end,
    resolution_image_path = coalesce(nullif(trim(coalesce(p_resolution_image_path, '')), ''), resolution_image_path),
    resolved_at = case when p_status = 'Resolved' then now() else resolved_at end
  where id = p_complaint_uuid;

  if p_resolution_image_path is not null and length(trim(p_resolution_image_path)) > 0 then
    insert into public.complaint_evidence(complaint_id, evidence_type, file_path, caption, uploaded_by)
    values (
      p_complaint_uuid,
      case when p_status = 'Resolved' then 'resolution' else 'investigation' end,
      trim(p_resolution_image_path),
      coalesce(clean_note, 'Department officer evidence'),
      actor.id
    );
  end if;

  insert into public.complaint_status_history(complaint_id, status, note, updated_by, updated_by_name, updated_by_role)
  values (p_complaint_uuid, p_status, coalesce(clean_note, 'Status updated to ' || p_status), actor.id, actor.full_name, actor.role);

  insert into public.complaint_updates(complaint_id, status, note)
  values (p_complaint_uuid, p_status, coalesce(clean_note, 'Status updated to ' || p_status));

  return true;
end;
$$;

-- 8e. Admin manage department officers (link existing auth user by email or update profile)
create or replace function public.admin_upsert_officer(
  p_email text,
  p_full_name text,
  p_role text,
  p_department_id uuid,
  p_is_active boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  target_uid uuid;
begin
  if not public.is_gov_admin() then
    raise exception 'Administrator privileges required';
  end if;

  if p_role not in ('admin', 'officer') then
    raise exception 'Role must be admin or officer';
  end if;

  if p_role = 'officer' and p_department_id is null then
    raise exception 'Department is required for department officers';
  end if;

  select id into target_uid from auth.users where lower(email) = lower(trim(p_email)) limit 1;
  if target_uid is null then
    raise exception 'No Supabase Auth user found with email %. Ask the official to sign up or create their account in Supabase Authentication first.', trim(p_email);
  end if;

  insert into public.government_profiles(id, email, full_name, role, department_id, is_active)
  values (target_uid, lower(trim(p_email)), trim(p_full_name), p_role, case when p_role = 'admin' then p_department_id else p_department_id end, coalesce(p_is_active, true))
  on conflict (id) do update
    set full_name = excluded.full_name,
        role = excluded.role,
        department_id = excluded.department_id,
        is_active = excluded.is_active,
        updated_at = now();

  return target_uid;
end;
$$;

-- 8f. Government analytics summary
create or replace function public.get_gov_analytics()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  actor record;
  dept_filter uuid;
begin
  select * into actor from public.government_profiles where id = auth.uid() and is_active = true;
  if actor is null then
    raise exception 'Government authorization required';
  end if;

  dept_filter := case when actor.role = 'admin' then null else actor.department_id end;

  return (
    with scoped as (
      select c.*, d.name as dept_name
      from public.complaints c
      left join public.departments d on d.id = c.department_id
      where dept_filter is null or c.department_id = dept_filter
    ),
    summary as (
      select
        count(*)::int as total,
        count(*) filter (where status = 'Submitted')::int as submitted,
        count(*) filter (where status = 'Under Verification')::int as under_verification,
        count(*) filter (where status = 'Verified')::int as verified,
        count(*) filter (where status = 'Assigned')::int as assigned,
        count(*) filter (where status = 'In Progress')::int as in_progress,
        count(*) filter (where status in ('Resolved', 'Closed'))::int as resolved,
        count(*) filter (where status = 'Rejected')::int as rejected,
        count(*) filter (where resolution_deadline is not null and resolution_deadline < now() and status not in ('Resolved', 'Closed', 'Rejected'))::int as overdue,
        round(avg(extract(epoch from (resolved_at - created_at)) / 3600.0) filter (where resolved_at is not null)::numeric, 1) as avg_resolution_hours
      from scoped
    ),
    by_dept as (
      select coalesce(jsonb_agg(jsonb_build_object(
        'department', coalesce(dept_name, 'Unassigned'),
        'total', total_cnt,
        'resolved', resolved_cnt,
        'open', open_cnt
      ) order by total_cnt desc), '[]'::jsonb) as items
      from (
        select
          dept_name,
          count(*)::int as total_cnt,
          count(*) filter (where status in ('Resolved', 'Closed'))::int as resolved_cnt,
          count(*) filter (where status not in ('Resolved', 'Closed', 'Rejected'))::int as open_cnt
        from scoped
        group by dept_name
      ) x
    ),
    avg_fb as (
      select
        count(f.id)::int as feedback_count,
        round(avg(f.rating)::numeric, 2) as avg_rating
      from public.complaint_feedback f
      join scoped s on s.id = f.complaint_id
    )
    select jsonb_build_object(
      'summary', to_jsonb(summary),
      'by_department', by_dept.items,
      'feedback', to_jsonb(avg_fb)
    )
    from summary, by_dept, avg_fb
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 9. Function Execute Permissions
-- ----------------------------------------------------------------------------
revoke all on function public.resolve_department_id(text) from public;
revoke all on function public.is_gov_official() from public;
revoke all on function public.is_gov_admin() from public;
revoke all on function public.current_gov_department_id() from public;
revoke all on function public.submit_complaint(text,text,text,double precision,double precision,text) from public;
revoke all on function public.track_complaint(text) from public;
revoke all on function public.track_complaint_details(text) from public;
revoke all on function public.get_public_map_complaints() from public;
revoke all on function public.get_public_stats() from public;
revoke all on function public.submit_feedback(text,int,text) from public;
revoke all on function public.get_my_gov_profile() from public;
revoke all on function public.find_duplicate_complaints(uuid) from public;
revoke all on function public.admin_update_complaint(uuid,text,uuid,text,timestamptz,text,uuid,text) from public;
revoke all on function public.officer_update_complaint(uuid,text,text,text) from public;
revoke all on function public.admin_upsert_officer(text,text,text,uuid,boolean) from public;
revoke all on function public.get_gov_analytics() from public;

grant execute on function public.submit_complaint(text,text,text,double precision,double precision,text) to anon, authenticated;
grant execute on function public.track_complaint(text) to anon, authenticated;
grant execute on function public.track_complaint_details(text) to anon, authenticated;
grant execute on function public.get_public_map_complaints() to anon, authenticated;
grant execute on function public.get_public_stats() to anon, authenticated;
grant execute on function public.submit_feedback(text,int,text) to anon, authenticated;

grant execute on function public.get_my_gov_profile() to authenticated;
grant execute on function public.find_duplicate_complaints(uuid) to authenticated;
grant execute on function public.admin_update_complaint(uuid,text,uuid,text,timestamptz,text,uuid,text) to authenticated;
grant execute on function public.officer_update_complaint(uuid,text,text,text) to authenticated;
grant execute on function public.admin_upsert_officer(text,text,text,uuid,boolean) to authenticated;
grant execute on function public.get_gov_analytics() to authenticated;

-- ----------------------------------------------------------------------------
-- 10. Storage Buckets & Policies
-- ----------------------------------------------------------------------------
-- 10a. Private citizen evidence bucket (already exists from 001; ensure policies for officials)
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('complaint-evidence', 'complaint-evidence', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists "Anonymous can upload complaint evidence" on storage.objects;
create policy "Anonymous can upload complaint evidence"
  on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'complaint-evidence');

drop policy if exists "Officials can view complaint evidence" on storage.objects;
create policy "Officials can view complaint evidence"
  on storage.objects for select to authenticated
  using (bucket_id = 'complaint-evidence' and public.is_gov_official());

-- 10b. Public-read resolution evidence bucket (ONLY officials can upload)
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('resolution-evidence', 'resolution-evidence', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists "Officials can upload resolution evidence" on storage.objects;
create policy "Officials can upload resolution evidence"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'resolution-evidence' and public.is_gov_official());

drop policy if exists "Public can view resolution evidence" on storage.objects;
create policy "Public can view resolution evidence"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'resolution-evidence');
