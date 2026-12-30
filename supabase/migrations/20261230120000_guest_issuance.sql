-- Reservations survive account deletion. Store only a keyed fingerprint of the network
-- address and prune on issuance. The global brake does not trust forwarded headers.
create table public.pace_guest_reservations (
  network_key text not null,
  reserved_at timestamptz not null default clock_timestamp()
);
alter table public.pace_guest_reservations enable row level security;
revoke all on public.pace_guest_reservations from public, anon, authenticated;

create function public.pace_reserve_guest(p_network_key text)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if p_network_key is null or p_network_key !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid network key';
  end if;
  -- Serialize the count + insert across edge instances. At most 100 rows.
  perform pg_catalog.pg_advisory_xact_lock(574230123);
  delete from public.pace_guest_reservations
    where reserved_at <= clock_timestamp() - interval '24 hours';
  if (select count(*) >= 100 or count(*) filter (where network_key = p_network_key) >= 3
        from public.pace_guest_reservations) then
    return false;
  end if;
  insert into public.pace_guest_reservations(network_key) values (p_network_key);
  return true;
end;
$$;
revoke all on function public.pace_reserve_guest(text) from public, anon, authenticated;
grant execute on function public.pace_reserve_guest(text) to service_role;
