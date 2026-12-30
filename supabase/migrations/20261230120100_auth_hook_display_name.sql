-- Display name only. Preserve provider allowlist, security context and grants.
create or replace function public.pace_before_user_created(event jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  provider text := event -> 'user' -> 'app_metadata' ->> 'provider';
begin
  if provider in ('google', 'apple') then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object(
    'error',
    jsonb_build_object(
      'http_code', 403,
      'message', 'Accounts are created through the PACE RUNNING app only.'
    )
  );
end;
$$;

grant execute on function public.pace_before_user_created(jsonb) to supabase_auth_admin;
revoke execute on function public.pace_before_user_created(jsonb) from public, anon, authenticated;
