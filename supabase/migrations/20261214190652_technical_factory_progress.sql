create schema if not exists factory_progress_private;
revoke all on schema factory_progress_private from public, anon, authenticated;
grant usage on schema factory_progress_private to service_role;

create table factory_progress_private.read_peers (
  technical_company uuid primary key references public.companies(id),
  production_company uuid not null,
  signing_key bytea not null check (octet_length(signing_key) = 32),
  publishable_key text not null
);
alter table factory_progress_private.read_peers enable row level security;
revoke all on factory_progress_private.read_peers from public, anon, authenticated, service_role;
grant select on factory_progress_private.read_peers to service_role;

-- Called by the Técnico server after authorizing the profile and reading the order under its RLS.
create function public.technical_factory_progress_ticket(p_company uuid, p_order uuid)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  peer factory_progress_private.read_peers%rowtype;
  batch record;
  delivery record;
  payload text;
begin
  select * into strict peer from factory_progress_private.read_peers where technical_company = p_company;
  select b.id, b.current_revision, b.approved_at into batch
    from public.technical_prod_batches b
    join public.production_contracts c on c.id=b.contract_id and c.company_id=b.company_id and c.active
    join public.technical_contracts tc on tc.contract_id=c.id and tc.company_id=c.company_id and tc.deleted_at is null
    where b.id=p_order and b.company_id=p_company and b.deleted_at is null;
  if not found then return jsonb_build_object('state','not_visible'); end if;

  select d.id, d.status into delivery from public.technical_department_deliveries d
    where d.company_id=p_company and d.prod_batch_id=p_order
      and d.department='producao' and d.delivery_type='ordem_producao'
    order by coalesce(d.delivered_at,d.created_at) desc, d.id desc limit 1;
  if batch.approved_at is null or delivery.id is null or delivery.status not in ('entregue','confirmado') then
    return jsonb_build_object('state','not_sent');
  end if;

  payload := jsonb_build_object('purpose','technical.factory-progress.v1','source',p_company,
    'target',peer.production_company,'order',p_order,'delivery',delivery.id,
    'revision',batch.current_revision,'approvedAt',batch.approved_at,
    'expires',floor(extract(epoch from statement_timestamp()))::bigint+60)::text;
  return jsonb_build_object('state','issued','payload',payload,'apiKey',peer.publishable_key,
    'signature',encode(extensions.hmac(convert_to(payload,'UTF8'),peer.signing_key,'sha256'),'hex'));
end $$;
revoke all on function public.technical_factory_progress_ticket(uuid,uuid) from public, anon, authenticated;
grant execute on function public.technical_factory_progress_ticket(uuid,uuid) to service_role;
