create table if not exists public.ea_referral_analytics_limits (
  rate_limit_key text primary key check (rate_limit_key ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null default now(),
  event_count smallint not null default 0 check (event_count between 0 and 80),
  updated_at timestamptz not null default now()
);
alter table public.ea_referral_analytics_limits enable row level security;
alter table public.ea_referral_analytics_limits force row level security;
revoke all on public.ea_referral_analytics_limits from public, anon, authenticated;
grant select, insert, update, delete on public.ea_referral_analytics_limits to service_role;
create index if not exists ea_referral_analytics_limits_updated_idx
  on public.ea_referral_analytics_limits(updated_at);

create or replace function public.ea_referral_claim_analytics_attempt(p_rate_limit_key text)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare v_row public.ea_referral_analytics_limits; v_now timestamptz:=now();
begin
  if p_rate_limit_key !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid analytics rate key' using errcode='22023';
  end if;
  -- Opportunistically prune a fixed-size batch of expired HMAC keys. This
  -- keeps the limiter table bounded without retaining raw IP addresses.
  delete from public.ea_referral_analytics_limits
    where rate_limit_key in (
      select rate_limit_key from public.ea_referral_analytics_limits
        where updated_at < v_now - interval '1 day'
        order by updated_at asc
        limit 100
    );
  insert into public.ea_referral_analytics_limits(rate_limit_key) values (p_rate_limit_key)
    on conflict(rate_limit_key) do nothing;
  select * into v_row from public.ea_referral_analytics_limits where rate_limit_key=p_rate_limit_key for update;
  if v_row.window_started_at < v_now - interval '10 minutes' then
    update public.ea_referral_analytics_limits set window_started_at=v_now,event_count=1,updated_at=v_now where rate_limit_key=p_rate_limit_key;
    return jsonb_build_object('allowed',true);
  end if;
  if v_row.event_count >= 80 then return jsonb_build_object('allowed',false); end if;
  update public.ea_referral_analytics_limits set event_count=event_count+1,updated_at=v_now where rate_limit_key=p_rate_limit_key;
  return jsonb_build_object('allowed',true);
end;
$$;
revoke all on function public.ea_referral_claim_analytics_attempt(text) from public, anon, authenticated;
grant execute on function public.ea_referral_claim_analytics_attempt(text) to service_role;
