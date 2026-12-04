-- Civic grievance starter schema. Run in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.complaints (
  id uuid primary key default gen_random_uuid(),
  complaint_id text not null unique,
  category text not null,
  description text not null check (char_length(description) between 5 and 2000),
  address text,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  image_path text,
  status text not null default 'Submitted'
    check (status in ('Submitted','Under Verification','Verified','Assigned','In Progress','Resolved','Closed','Rejected','Reopened')),
  department_id uuid references public.departments(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists complaints_created_at_idx on public.complaints(created_at desc);
create index if not exists complaints_location_idx on public.complaints(latitude,longitude);
create index if not exists complaints_status_idx on public.complaints(status);

create table if not exists public.complaint_updates (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references public.complaints(id) on delete cascade,
  status text not null,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.complaint_feedback (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references public.complaints(id) on delete cascade,
  rating int not null check (rating between 1 and 5),
  comment text check (comment is null or char_length(comment) <= 1000),
  created_at timestamptz not null default now()
);

-- Generate a non-sequential public reference.
create or replace function public.make_complaint_id()
returns text language sql volatile as $$
  select 'CG-' || to_char(now() at time zone 'utc','YYYY') || '-' ||
         upper(substr(encode(gen_random_bytes(6),'hex'),1,10));
$$;

alter table public.complaints enable row level security;
alter table public.departments enable row level security;
alter table public.complaint_updates enable row level security;
alter table public.complaint_feedback enable row level security;

-- No direct anonymous SELECT or INSERT. Anonymous users use restricted RPCs below.
revoke all on public.complaints, public.departments, public.complaint_updates, public.complaint_feedback from anon, authenticated;
grant usage on schema public to anon, authenticated;

create or replace function public.submit_complaint(
  p_category text, p_description text, p_address text,
  p_lat double precision, p_lng double precision, p_image_path text default null
) returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  new_id uuid;
  public_id text;
begin
  if p_category is null or length(trim(p_category)) = 0 or length(p_category) > 100 then
    raise exception 'Choose a valid category';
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
  insert into public.complaints(complaint_id,category,description,address,latitude,longitude,image_path)
  values(public_id,trim(p_category),trim(p_description),nullif(trim(p_address),''),p_lat,p_lng,p_image_path)
  returning id into new_id;

  insert into public.complaint_updates(complaint_id,status,note)
  values(new_id,'Submitted','Complaint received');

  return public_id;
end;
$$;

-- ID-only tracking returns only a limited public subset. IDs are random but still shareable.
create or replace function public.track_complaint(p_complaint_id text)
returns table(complaint_id text, category text, status text, department_name text, created_at timestamptz)
language sql stable security definer set search_path = public
as $$
  select c.complaint_id,c.category,c.status,d.name,c.created_at
  from public.complaints c left join public.departments d on d.id=c.department_id
  where c.complaint_id = upper(trim(p_complaint_id))
  limit 1;
$$;

create or replace function public.submit_feedback(p_complaint_id text,p_rating int,p_comment text default null)
returns boolean language plpgsql security definer set search_path = public
as $$
declare target_id uuid;
begin
  if p_rating not between 1 and 5 then raise exception 'Rating must be between 1 and 5'; end if;
  select id into target_id from public.complaints
  where complaint_id=upper(trim(p_complaint_id)) and status in ('Resolved','Closed');
  if target_id is null then raise exception 'Feedback is available after resolution'; end if;
  insert into public.complaint_feedback(complaint_id,rating,comment)
  values(target_id,p_rating,left(p_comment,1000));
  return true;
end;
$$;

revoke all on function public.submit_complaint(text,text,text,double precision,double precision,text) from public;
revoke all on function public.track_complaint(text) from public;
revoke all on function public.submit_feedback(text,int,text) from public;
grant execute on function public.submit_complaint(text,text,text,double precision,double precision,text) to anon;
grant execute on function public.track_complaint(text) to anon;
grant execute on function public.submit_feedback(text,int,text) to anon;

-- Private evidence bucket. Anonymous uploads are permitted for this starter.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('complaint-evidence','complaint-evidence',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy "Anonymous can upload complaint evidence"
on storage.objects for insert to anon
with check (bucket_id='complaint-evidence');

-- Department seed data
insert into public.departments(name) values
('Roads Department'),('Sanitation Department'),('Drainage Department'),
('Electrical Department'),('Water Supply Department'),('Other Civic Services')
on conflict (name) do nothing;
