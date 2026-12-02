-- =============================================================================
-- Beyond DIY - DEMO DATA for Part 0.2 (run after seed.sql and schema-part-0.2.sql)
-- Creates the demo jobs by calling the real app functions as each demo person,
-- so the demo follows exactly the same rules as the app.
-- New demo accounts reuse the password you set in seed.sql.
-- =============================================================================

create or replace function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create or replace function pg_temp.admin() returns void language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

begin;

-- ---------------------------------------------------------------------------
-- Two more demo tradespeople (same demo password as everyone else)
-- ---------------------------------------------------------------------------
do $$
declare
  pw text := (select encrypted_password from auth.users where email = 'aoife.owner@example.com');
  u record;
begin
  if pw is null then
    raise exception 'Run seed.sql first';
  end if;
  for u in select * from (values
    ('00000000-0000-4000-a000-000000000013'::uuid, 'fergal.trade@example.com', 'Fergal Doyle'),
    ('00000000-0000-4000-a000-000000000014'::uuid, 'shauna.trade@example.com', 'Shauna McKee')
  ) as t(id, email, full_name) loop
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                            raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                            confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, pw, now(),
            '{"provider":"email","providers":["email"]}',
            jsonb_build_object('full_name', u.full_name, 'account_type', 'tradesperson',
                         'confirmed_adult', 'true', 'privacy_notice_version', 'draft-2026-11', 'terms_version', 'draft-2026-11'),
            now(), now(), '', '', '', '');
    insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (u.id::text, u.id, jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
            'email', now(), now(), now());
  end loop;
end $$;

insert into public.trade_businesses (id, owner_profile_id, business_type, trading_name, verification_status) values
  ('50000000-0000-4000-a000-000000000003', '00000000-0000-4000-a000-000000000013', 'sole_trader', 'Doyle Handyman Services', 'verified'),
  ('50000000-0000-4000-a000-000000000004', '00000000-0000-4000-a000-000000000014', 'sole_trader', 'McKee Plumbing', 'verified');
update public.account_verifications set status = 'verified', reviewed_at = now()
where profile_id in ('00000000-0000-4000-a000-000000000013', '00000000-0000-4000-a000-000000000014');

-- Base locations (simulated) and availability
update public.trade_businesses set base_latitude = 54.5900, base_longitude = -5.9300, is_available = true
where id = '50000000-0000-4000-a000-000000000001';   -- Declan, central Belfast
update public.trade_businesses set base_latitude = 54.6000, base_longitude = -5.9000, is_available = true
where id = '50000000-0000-4000-a000-000000000002';   -- Orla, east Belfast
update public.trade_businesses set base_latitude = 54.5700, base_longitude = -5.9600, is_available = true
where id = '50000000-0000-4000-a000-000000000003';   -- Fergal, south Belfast
update public.trade_businesses set base_latitude = 54.6400, base_longitude = -5.9400, is_available = true
where id = '50000000-0000-4000-a000-000000000004';   -- Shauna, north (further away)

insert into public.business_trades (business_id, trade_code) values
  ('50000000-0000-4000-a000-000000000001', 'plumbing'),
  ('50000000-0000-4000-a000-000000000001', 'gas'),
  ('50000000-0000-4000-a000-000000000001', 'oil_heating'),
  ('50000000-0000-4000-a000-000000000002', 'electrical'),
  ('50000000-0000-4000-a000-000000000003', 'handyman'),
  ('50000000-0000-4000-a000-000000000004', 'plumbing');

insert into public.business_credentials (business_id, kind, reference, expires_on, status, reviewed_at) values
  ('50000000-0000-4000-a000-000000000001', 'gas_safe', '5551234', '2027-06-30', 'verified', now()),
  ('50000000-0000-4000-a000-000000000001', 'oftec', 'C12345', '2027-04-30', 'verified', now()),
  ('50000000-0000-4000-a000-000000000001', 'watersafe', 'WS-DEMO-01', null, 'verified', now()),
  ('50000000-0000-4000-a000-000000000001', 'public_liability_insurance', 'PLI-DEMO-001', '2027-03-31', 'verified', now()),
  ('50000000-0000-4000-a000-000000000002', 'niceic', 'NIC-DEMO-77', '2027-08-31', 'verified', now()),
  ('50000000-0000-4000-a000-000000000002', 'public_liability_insurance', 'PLI-DEMO-002', '2027-05-31', 'verified', now()),
  ('50000000-0000-4000-a000-000000000003', 'public_liability_insurance', 'PLI-DEMO-003', '2027-01-31', 'verified', now()),
  ('50000000-0000-4000-a000-000000000004', 'public_liability_insurance', 'PLI-DEMO-004', '2027-02-28', 'verified', now());

-- ---------------------------------------------------------------------------
-- Demo jobs, created through the app functions
-- ---------------------------------------------------------------------------
do $$
declare
  aoife  constant uuid := '00000000-0000-4000-a000-000000000001';
  sean   constant uuid := '00000000-0000-4000-a000-000000000004';
  erin   constant uuid := '00000000-0000-4000-a000-000000000005';
  tomas  constant uuid := '00000000-0000-4000-a000-000000000006';
  declan constant uuid := '00000000-0000-4000-a000-000000000007';
  p1     constant uuid := '10000000-0000-4000-a000-000000000001';
  v_issue uuid; v_job uuid; v_offer uuid; v_quote uuid;
begin
  -- Job 1: finished and reviewed. Sean's dripping tap, fixed by Declan.
  perform pg_temp.login(sean);
  select r.issue_id into v_issue from public.report_issue(p1, '20000000-0000-4000-a000-000000000001', 'plumbing',
                                                          'Kitchen tap has been dripping constantly for two days.') r;
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  v_job := public.decide_issue(v_issue, true);
  perform pg_temp.admin(); perform pg_temp.login(declan);
  select o.offer_id into v_offer from public.my_job_offers() o limit 1;
  perform public.respond_to_offer(v_offer, true);
  v_quote := public.submit_quote(v_job, 'service_fee', '[{"description":"Call-out and inspection","quantity":1,"unit_price_pence":8000}]');
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  perform public.decide_quote(v_quote, true, true);
  perform pg_temp.admin(); perform pg_temp.login(declan);
  insert into public.job_evidence (job_id, kind, file_path) values
    (v_job, 'before_photo', v_issue || '/evidence/demo-before.jpg'),
    (v_job, 'after_photo',  v_issue || '/evidence/demo-after.jpg');
  perform public.complete_job(v_job);
  perform public.leave_review(v_job, 'landlord', 5, 'Clear instructions and paid promptly.');
  perform public.leave_review(v_job, 'tenant', 5, 'Was home as agreed and the kitchen was clear.');
  perform pg_temp.admin(); perform pg_temp.login(sean);
  perform public.leave_review(v_job, 'tradesperson', 5, 'On time, tidy, and explained the fix.');
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  perform public.leave_review(v_job, 'tradesperson', 4, 'Good work. Photos were helpful.');

  -- Job 2: waiting for Aoife to approve the service fee. Erin's cold radiator (oil heating).
  perform pg_temp.admin(); perform pg_temp.login(erin);
  select r.issue_id into v_issue from public.report_issue(p1, '20000000-0000-4000-a000-000000000002', 'heating',
                                                          'Radiator in my room stays cold even when the heating is on.') r;
  perform pg_temp.admin(); perform pg_temp.login(aoife);
  v_job := public.decide_issue(v_issue, true);
  perform pg_temp.admin(); perform pg_temp.login(declan);
  select o.offer_id into v_offer from public.my_job_offers() o limit 1;
  perform public.respond_to_offer(v_offer, true);
  perform public.submit_quote(v_job, 'service_fee', '[{"description":"Oil boiler and radiator inspection","quantity":1,"unit_price_pence":6500}]');

  -- Report 3: waiting for Aoife's approval. Tomas's wardrobe hinge.
  perform pg_temp.admin(); perform pg_temp.login(tomas);
  perform public.report_issue(p1, '20000000-0000-4000-a000-000000000003', 'carpentry',
                              'Wardrobe door hinge has come loose and the door will not close.');
  perform pg_temp.admin();
end $$;

-- A scripted assistant conversation for Sean
insert into public.assistant_messages (profile_id, role, content) values
  ('00000000-0000-4000-a000-000000000004', 'user', 'My tap is dripping, what should I do?'),
  ('00000000-0000-4000-a000-000000000004', 'assistant', 'I can help you report it. Tap "Report a problem", choose Plumbing, and add a photo. Your landlord will approve the visit.');

commit;

select j.job_code, c.label as category, j.status, b.trading_name as tradesperson
from public.jobs j
join public.issues i on i.id = j.issue_id
join public.issue_categories c on c.code = i.category_code
left join public.trade_businesses b on b.id = j.assigned_business_id
order by j.created_at;
