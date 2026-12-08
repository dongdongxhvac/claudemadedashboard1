-- Migration 0172 — Binney St wall screen: board key 'btv' + the on-call list.
--
-- 1. The Shop TV card's RPCs (0138 / 0142 / 0151) only knew UPark's boards.
--    Binney St gets its own wall ("Binney Performance & Status", /binney/tv,
--    layout key 'btv'), so both allow-lists gain it. Which boards a kiosk can
--    actually show is decided in the app by the kiosk's home site
--    (useTvLayout: TV_SITE_LAYOUTS) — a UPark screen set to 'btv' simply
--    falls back to its own default.
-- 2. The managers' "ON CALL thru 5/26/27" sheet (Don, 2026-12-08): one week
--    per row, Wednesday to Wednesday, two people per week. Stored as one
--    jsonb document in site_reference ('binney', 'oncall'), full names as in
--    users.full_name (Ricky = Richard Fidler, Bob = Robert Knowlton, Harry =
--    Herayre Donoyan, Mike = Michael Perkins, Ed = Edward Twyman, Justin =
--    Justin McGaffigan — highlighted as a floater on the sheet). Editable at
--    Binney Admin › On-call; RLS as for every site_reference row (0154).
--
-- Rollback: delete from site_reference where site_code='binney' and key='oncall';
--           re-run 0151 to restore the old allow-lists.

begin;

create or replace function public.set_tv_layout(p_user_id uuid, p_layout text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller  users%rowtype;
  v_is_lead boolean := false;
  v_new     jsonb;
begin
  select u.* into v_caller
    from users u
   where u.auth_user_id = auth.uid() and u.active
   limit 1;
  if v_caller.id is null then
    raise exception 'no active user row for caller';
  end if;

  select coalesce(ep.is_lead, false) into v_is_lead
    from engineer_profiles ep
   where ep.user_id = v_caller.id;

  if not (v_caller.role in ('admin', 'manager', 'director')
          or coalesce(v_caller.is_manager, false)
          or coalesce(v_is_lead, false)) then
    raise exception 'admin, manager or lead only';
  end if;

  if p_layout not in ('tv', 'tv2', 'tv3', 'tv4', 'btv', 'rotate') then
    raise exception 'unknown tv layout: %', p_layout;
  end if;

  update users
     set preferences = coalesce(preferences, '{}'::jsonb) || jsonb_build_object('tv_layout', p_layout),
         updated_at  = now()
   where id = p_user_id and role = 'tv'
   returning preferences into v_new;

  if v_new is null then
    raise exception 'not a tv (kiosk) account';
  end if;

  return v_new;
end;
$$;

grant execute on function public.set_tv_layout(uuid, text) to authenticated;

create or replace function public.set_tv_layout_enabled(p_user_id uuid, p_layout text, p_enabled boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller  users%rowtype;
  v_is_lead boolean := false;
  v_off     jsonb;
  v_new     jsonb;
begin
  select u.* into v_caller
    from users u
   where u.auth_user_id = auth.uid() and u.active
   limit 1;
  if v_caller.id is null then
    raise exception 'no active user row for caller';
  end if;

  select coalesce(ep.is_lead, false) into v_is_lead
    from engineer_profiles ep
   where ep.user_id = v_caller.id;

  if not (v_caller.role in ('admin', 'manager', 'director')
          or coalesce(v_caller.is_manager, false)
          or coalesce(v_is_lead, false)) then
    raise exception 'admin, manager or lead only';
  end if;

  if p_layout not in ('tv', 'tv2', 'tv3', 'tv4', 'btv') then
    raise exception 'unknown tv layout: %', p_layout;
  end if;

  select coalesce(preferences->'tv_layouts_off', '[]'::jsonb) into v_off
    from users where id = p_user_id and role = 'tv';
  if v_off is null then
    raise exception 'not a tv (kiosk) account';
  end if;
  if jsonb_typeof(v_off) <> 'array' then
    v_off := '[]'::jsonb;
  end if;

  select coalesce(jsonb_agg(e), '[]'::jsonb) into v_off
    from jsonb_array_elements(v_off) e
   where e <> to_jsonb(p_layout);
  if not p_enabled then
    v_off := v_off || to_jsonb(p_layout);
  end if;

  update users
     set preferences = coalesce(preferences, '{}'::jsonb) || jsonb_build_object('tv_layouts_off', v_off),
         updated_at  = now()
   where id = p_user_id and role = 'tv'
   returning preferences into v_new;

  return v_new;
end;
$$;

grant execute on function public.set_tv_layout_enabled(uuid, text, boolean) to authenticated;

insert into site_reference (site_code, key, value) values ('binney', 'oncall', $json$
{
  "weeks": [
    { "start": "2026-12-09", "end": "2026-12-16", "names": ["Gary Li", "Tommy McGovern"] },
    { "start": "2026-12-16", "end": "2026-12-23", "names": ["Joe Medeiros", "Herayre Donoyan"] },
    { "start": "2026-12-23", "end": "2026-12-30", "names": ["Imtiyaz Khalifa", "Angelo Furtado"] },
    { "start": "2026-12-30", "end": "2027-01-06", "names": ["Herbert Pinto", "Alberto Pires"] },
    { "start": "2027-01-06", "end": "2027-01-13", "names": ["Robert Knowlton", "Danjel Sallaku"] },
    { "start": "2027-01-13", "end": "2027-01-20", "names": ["Kevin Caro", "Michael Perkins"] },
    { "start": "2027-01-20", "end": "2027-01-27", "names": ["Colin Reilly", "Pedro Cuevas"] },
    { "start": "2027-01-27", "end": "2027-02-03", "names": ["Richard Fidler", "Hector Rivera"] },
    { "start": "2027-02-03", "end": "2027-02-10", "names": ["Peyton McGaffigan", "John Nardone"] },
    { "start": "2027-02-10", "end": "2027-02-17", "names": ["Edward Twyman", "Justin McGaffigan"] },
    { "start": "2027-02-17", "end": "2027-02-24", "names": ["Gary Li", "Marco Morales"] },
    { "start": "2027-02-24", "end": "2027-03-03", "names": ["Kyle Gillespie", "Tommy McGovern"] },
    { "start": "2027-03-03", "end": "2027-03-10", "names": ["Joe Medeiros", "Herayre Donoyan"] },
    { "start": "2027-03-10", "end": "2027-03-17", "names": ["Angelo Furtado", "Imtiyaz Khalifa"] },
    { "start": "2027-03-17", "end": "2027-03-24", "names": ["Herbert Pinto", "Alberto Pires"] },
    { "start": "2027-03-24", "end": "2027-03-31", "names": ["Danjel Sallaku", "Robert Knowlton"] },
    { "start": "2027-03-31", "end": "2027-04-07", "names": ["Kevin Caro", "Michael Perkins"] },
    { "start": "2027-04-07", "end": "2027-04-14", "names": ["Pedro Cuevas", "Colin Reilly"] },
    { "start": "2027-04-14", "end": "2027-04-21", "names": ["Richard Fidler", "Hector Rivera"] },
    { "start": "2027-04-21", "end": "2027-04-28", "names": ["Peyton McGaffigan", "John Nardone"] },
    { "start": "2027-04-28", "end": "2027-05-05", "names": ["Edward Twyman", "Justin McGaffigan"] },
    { "start": "2027-05-05", "end": "2027-05-12", "names": ["Gary Li", "Marco Morales"] },
    { "start": "2027-05-12", "end": "2027-05-19", "names": ["Kyle Gillespie", "Tommy McGovern"] },
    { "start": "2027-05-19", "end": "2027-05-26", "names": ["Joe Medeiros", "Herayre Donoyan"] }
  ]
}
$json$::jsonb)
on conflict (site_code, key) do nothing;

commit;
