create or replace function public.technical_factory_progress_ticket(p_company uuid, p_order uuid)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  peer factory_progress_private.read_peers%rowtype;
  batch record;
  delivery record;
  payload text;
  order_revision jsonb;
begin
  select * into strict peer from factory_progress_private.read_peers where technical_company = p_company;
  select b.id, b.approved_at into batch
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

  -- Earlier order schemas identify their revision by the exact approval timestamp.
  if exists (select 1 from pg_catalog.pg_attribute
     where attrelid='public.technical_prod_batches'::regclass and attname='current_revision' and not attisdropped) then
    select to_jsonb(b.current_revision) into order_revision from public.technical_prod_batches b
      where b.id=p_order and b.company_id=p_company;
  end if;
  order_revision := coalesce(order_revision, to_jsonb(batch.approved_at));

  payload := jsonb_build_object('purpose','technical.factory-progress.v1','source',p_company,
    'target',peer.production_company,'order',p_order,'delivery',delivery.id,
    'revision',order_revision,'approvedAt',batch.approved_at,
    'expires',floor(extract(epoch from statement_timestamp()))::bigint+60)::text;
  return jsonb_build_object('state','issued','payload',payload,'apiKey',peer.publishable_key,
    'signature',encode(extensions.hmac(convert_to(payload,'UTF8'),peer.signing_key,'sha256'),'hex'));
end $$;
revoke all on function public.technical_factory_progress_ticket(uuid,uuid) from public, anon, authenticated;
grant execute on function public.technical_factory_progress_ticket(uuid,uuid) to service_role;
