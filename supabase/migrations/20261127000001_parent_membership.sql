alter table public.household_members
  drop constraint household_members_role_check,
  add constraint household_members_role_check check (role in ('owner', 'parent'));

create table public.household_invitations (
  token uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  email text not null,
  expires_at timestamptz not null default (clock_timestamp() + interval '168 hours'),
  unique (household_id, email)
);

create table public.household_parent_history (
  household_id uuid not null references public.households(id) on delete cascade,
  parent_id uuid not null,
  email text not null,
  primary key (household_id, parent_id)
);

alter table public.household_invitations enable row level security;
alter table public.household_parent_history enable row level security;
revoke all on public.household_invitations, public.household_parent_history from anon, authenticated;

create function public.invite_parent(household uuid, invited_email text) returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare invitation uuid;
begin
  if not exists (
    select 1 from public.household_members
    where parent_id = auth.uid() and household_id = household and role = 'owner'
  ) then
    raise exception 'Owner access required' using errcode = '42501';
  end if;
  if invited_email is null or char_length(trim(invited_email)) > 254
     or trim(invited_email) !~ '^[^[:space:]@]+@[^[:space:]@]+$' then
    raise exception 'Invalid email' using errcode = '22023';
  end if;
  perform 1 from public.households where id = household for update;
  insert into public.household_invitations (household_id, email)
    values (household, lower(trim(invited_email)))
    on conflict (household_id, email) do update
      set token = excluded.token, expires_at = excluded.expires_at
    returning token into invitation;
  return invitation;
end;
$$;

create function public.redeem_parent_invitation(invitation uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  accepted public.household_invitations;
  target_household uuid;
begin
  select i.household_id into target_household from public.household_invitations i where i.token = invitation;
  perform 1 from public.households where id = target_household for update;
  delete from public.household_invitations i
    using auth.users u
    where i.token = invitation and i.expires_at > clock_timestamp()
      and u.id = auth.uid() and u.email_confirmed_at is not null
      and lower(u.email) = i.email
    returning i.* into accepted;
  if not found then
    raise exception 'Invitation is unavailable' using errcode = '42501';
  end if;
  insert into public.household_members (parent_id, household_id, role)
    values (auth.uid(), accepted.household_id, 'parent');
  insert into public.household_parent_history (household_id, parent_id, email)
    values (accepted.household_id, auth.uid(), accepted.email)
    on conflict (household_id, parent_id) do update set email = excluded.email;
end;
$$;

create function public.remove_parent(household uuid, member uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.household_members
    where parent_id = auth.uid() and household_id = household and role = 'owner'
  ) then
    raise exception 'Owner access required' using errcode = '42501';
  end if;
  perform 1 from public.households where id = household for update;
  delete from public.household_members
    where parent_id = member and household_id = household and role = 'parent';
  if found then
    delete from public.household_invitations i
      where i.household_id = household and i.email in (
        select email from public.household_parent_history where household_id = household and parent_id = member
        union all select lower(email) from auth.users where id = member
      );
  end if;
end;
$$;

create function public.household_parents(household uuid)
  returns table (id uuid, email text, active boolean, owner boolean)
  language sql stable security definer set search_path = ''
as $$
  select history.parent_id, history.email, member.parent_id is not null, false
  from public.household_parent_history history
  left join public.household_members member
    on member.parent_id = history.parent_id and member.household_id = history.household_id
  where history.household_id = household
    and exists (select 1 from public.household_members where parent_id = auth.uid() and household_id = household)
  union all
  select member.parent_id, u.email::text, true, true
  from public.household_members member
  join auth.users u on u.id = member.parent_id
  where member.household_id = household and member.role = 'owner'
    and exists (select 1 from public.household_members where parent_id = auth.uid() and household_id = household);
$$;

revoke execute on function public.invite_parent(uuid, text), public.redeem_parent_invitation(uuid),
  public.remove_parent(uuid, uuid), public.household_parents(uuid) from public, anon;
grant execute on function public.invite_parent(uuid, text), public.redeem_parent_invitation(uuid),
  public.remove_parent(uuid, uuid), public.household_parents(uuid) to authenticated;
