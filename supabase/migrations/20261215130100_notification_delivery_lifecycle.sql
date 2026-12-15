alter table public.ea_referral_outbox
  add column if not exists provider_message_id text;

alter table public.ea_referral_outbox
  drop constraint if exists ea_referral_outbox_status_check;
alter table public.ea_referral_outbox
  add constraint ea_referral_outbox_status_check
  check (status in ('pending','sending','sent','provider_accepted','delivered','bounced','failed','cancelled'));
update public.ea_referral_outbox set status = 'provider_accepted' where status = 'sent';
create unique index if not exists ea_referral_outbox_provider_message_idx
  on public.ea_referral_outbox(provider_message_id)
  where provider_message_id is not null;
