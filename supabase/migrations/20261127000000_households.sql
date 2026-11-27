create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80)
);

create table public.household_members (
  parent_id uuid primary key references auth.users(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  role text not null check (role = 'owner')
);

alter table public.households enable row level security;
alter table public.household_members enable row level security;

revoke all on public.households, public.household_members from anon, authenticated;
grant select on public.households, public.household_members to authenticated;

create policy "Parents see their own current membership"
  on public.household_members for select to authenticated
  using (parent_id = (select auth.uid()));

create policy "Parents see their household"
  on public.households for select to authenticated
  using (exists (
    select 1 from public.household_members
    where household_id = households.id and parent_id = (select auth.uid())
  ));

create function public.create_household(household_name text) returns public.households
  language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  household public.households;
begin
  if actor is null then
    raise exception 'Sign in to create a household' using errcode = '42501';
  end if;

  insert into public.households (name)
    values (trim(household_name)) returning * into household;
  insert into public.household_members (parent_id, household_id, role)
    values (actor, household.id, 'owner');
  return household;
end;
$$;

revoke all on function public.create_household(text) from public;
grant execute on function public.create_household(text) to authenticated;
