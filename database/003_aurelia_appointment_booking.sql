begin;

create table if not exists aurelia.booking_settings (
    singleton boolean primary key default true check (singleton),
    enabled boolean not null default false,
    consultation_fee_ngn integer not null default 15000 check (consultation_fee_ngn >= 0)
);

insert into aurelia.booking_settings default values on conflict (singleton) do nothing;

create table if not exists aurelia.booking_closures (
    clinic_date date primary key
);

create table if not exists aurelia.appointments (
    appointment_id uuid primary key default gen_random_uuid(),
    lead_id text not null references aurelia.leads(lead_id),
    session_id text not null,
    starts_at timestamptz not null,
    service_code text not null check (service_code in ('dental', 'dermatology', 'wellness')),
    consultation_fee_ngn integer not null check (consultation_fee_ngn >= 0),
    status text not null default 'confirmed' check (status in ('confirmed', 'cancelled')),
    created_at timestamptz not null default now()
);

create unique index if not exists appointments_one_confirmed_slot
    on aurelia.appointments (starts_at) where status = 'confirmed';

create or replace function aurelia.available_consultation_slots()
returns table (starts_at timestamptz)
language sql stable
set search_path = pg_catalog, aurelia
as $$
    with clinic_days as (
        select (now() at time zone 'Africa/Lagos')::date + day_offset as clinic_date
        from generate_series(0, 30) as g(day_offset)
    ), clinic_slots as (
        select (d.clinic_date + make_interval(mins => minute_in_day))
            at time zone 'Africa/Lagos' as starts_at
        from clinic_days d
        cross join generate_series(540, 990, 30) as g(minute_in_day)
        where extract(isodow from d.clinic_date) <= 5
            and not exists (select 1 from aurelia.booking_closures c where c.clinic_date = d.clinic_date)
    )
    select s.starts_at
    from clinic_slots s
    where (select enabled from aurelia.booking_settings where singleton)
        and s.starts_at >= now() + interval '24 hours'
        and s.starts_at <= now() + interval '30 days'
        and not exists (
            select 1 from aurelia.appointments a where a.starts_at = s.starts_at and a.status = 'confirmed'
        )
    order by s.starts_at;
$$;

create or replace function aurelia.website_booking_availability()
returns jsonb
language sql stable
set search_path = pg_catalog, aurelia
as $$
    select jsonb_build_object(
        'ok', true, 'enabled', b.enabled, 'timezone', 'Africa/Lagos',
        'duration_minutes', 30, 'consultation_fee_ngn', b.consultation_fee_ngn,
        'slots', coalesce((select jsonb_agg(starts_at order by starts_at) from aurelia.available_consultation_slots()), '[]'::jsonb)
    )
    from aurelia.booking_settings b where b.singleton;
$$;

create or replace function aurelia.book_website_consultation(
    p_starts_at timestamptz, p_service_code text, p_name text, p_email text, p_phone text, p_session_id text
)
returns jsonb
language plpgsql
set search_path = pg_catalog, aurelia
as $$
declare
    settings aurelia.booking_settings%rowtype;
    appointment aurelia.appointments%rowtype;
    booked_lead_id text;
    v_email text := nullif(lower(btrim(p_email)), '');
    v_phone text := nullif(btrim(p_phone), '');
    v_name text := nullif(btrim(p_name), '');
    v_service_name text;
begin
    select * into settings from aurelia.booking_settings where singleton;
    if not coalesce(settings.enabled, false) then
        return jsonb_build_object('ok', false, 'status', 503, 'code', 'booking_closed');
    end if;

    if p_starts_at is null or not isfinite(p_starts_at) or p_service_code is null
        or p_service_code not in ('dental', 'dermatology', 'wellness') or v_name is null or length(v_name) > 120
        or coalesce(p_session_id, '') !~ '^web_[0-9a-f-]{36}$'
        or (v_email is null) = (v_phone is null)
        or (v_email is not null and (length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'))
        or (v_phone is not null and v_phone !~ '^\+[1-9][0-9]{7,14}$') then
        return jsonb_build_object('ok', false, 'status', 400, 'code', 'invalid_booking');
    end if;

    if p_starts_at < now() or p_starts_at > now() + interval '30 days' then
        return jsonb_build_object('ok', false, 'status', 409, 'code', 'slot_unavailable');
    end if;

    -- Serialize reservations for the same time. The unique index is the final constraint.
    perform pg_advisory_xact_lock(172409, (extract(epoch from p_starts_at) / 60)::integer);

    select a.* into appointment
    from aurelia.appointments a join aurelia.leads l on l.lead_id = a.lead_id
    where a.starts_at = p_starts_at and a.status = 'confirmed'
        and a.session_id = p_session_id and a.service_code = p_service_code
        and (l.email = v_email or l.phone = v_phone);

    if not found then
        if not exists (select 1 from aurelia.available_consultation_slots() s where s.starts_at = p_starts_at) then
            return jsonb_build_object('ok', false, 'status', 409, 'code', 'slot_unavailable');
        end if;

        v_service_name := case p_service_code
            when 'dental' then 'Dental care' when 'dermatology' then 'Dermatology' else 'Wellness' end;

        insert into aurelia.leads (lead_id, name, email, phone, interest, service_code,
            lead_score, status, first_session_id, last_session_id, booking_confirmed_at)
        values ('lead_booking_' || gen_random_uuid()::text, v_name, v_email, v_phone, v_service_name, p_service_code,
            'Hot', 'booking_confirmed', p_session_id, p_session_id, now())
        on conflict do nothing
        returning lead_id into booked_lead_id;

        if booked_lead_id is null then
            update aurelia.leads l
            set updated_at = now(), service_code = p_service_code, interest = v_service_name,
                lead_score = 'Hot', status = 'booking_confirmed', last_session_id = p_session_id,
                first_session_id = coalesce(l.first_session_id, p_session_id), booking_confirmed_at = now()
            where l.email = v_email or l.phone = v_phone
            returning l.lead_id into strict booked_lead_id;
        end if;

        insert into aurelia.appointments (lead_id, session_id, starts_at, service_code, consultation_fee_ngn)
        values (booked_lead_id, p_session_id, p_starts_at, p_service_code, settings.consultation_fee_ngn)
        returning * into appointment;
    end if;

    return jsonb_build_object(
        'ok', true, 'status', 200, 'reference', appointment.appointment_id,
        'starts_at', appointment.starts_at, 'service_code', appointment.service_code,
        'duration_minutes', 30, 'consultation_fee_ngn', appointment.consultation_fee_ngn,
        'timezone', 'Africa/Lagos'
    );
end;
$$;

grant select on aurelia.booking_settings, aurelia.booking_closures to aurelia_n8n;
grant select, insert on aurelia.appointments to aurelia_n8n;
revoke all on function aurelia.available_consultation_slots() from public;
revoke all on function aurelia.website_booking_availability() from public;
revoke all on function aurelia.book_website_consultation(timestamptz, text, text, text, text, text) from public;
grant execute on function aurelia.available_consultation_slots() to aurelia_n8n;
grant execute on function aurelia.website_booking_availability() to aurelia_n8n;
grant execute on function aurelia.book_website_consultation(timestamptz, text, text, text, text, text) to aurelia_n8n;

commit;
