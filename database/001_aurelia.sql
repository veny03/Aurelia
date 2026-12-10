begin;

create schema if not exists aurelia;
revoke all on schema aurelia from public;

create table if not exists aurelia.website_visits (
    session_id text primary key,
    visited_at timestamptz not null default now(),
    landing_page text not null,
    source text not null default 'direct',
    medium text,
    campaign text
);

create table if not exists aurelia.leads (
    lead_id text primary key,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    name text,
    email text check (email = lower(btrim(email)) and email <> ''),
    phone text check (phone ~ '^\+[1-9][0-9]{7,14}$'),
    interest text,
    budget text,
    timeline text,
    lead_score text not null default 'New Inquiry'
        check (lead_score in ('New Inquiry', 'Warm', 'Hot', 'Out of scope', 'Cold')),
    status text not null default 'new_inquiry',
    conversation_summary text,
    notes text,
    follow_up_due_at timestamptz,
    follow_up_status text not null default 'not_scheduled',
    follow_up_sent_at timestamptz,
    follow_up_key text,
    hot_alert_sent_at timestamptz,
    service_code text,
    timing_code text,
    -- Visit capture can fail independently of a successful consultation request.
    first_session_id text,
    last_session_id text,
    follow_up_requested boolean not null default false,
    follow_up_requested_at timestamptz,
    booking_confirmed_at timestamptz,
    check (email is not null or phone is not null)
);

create unique index if not exists leads_email_unique
    on aurelia.leads (email) where email is not null;
create unique index if not exists leads_phone_unique
    on aurelia.leads (phone) where phone is not null;
create unique index if not exists leads_follow_up_key_unique
    on aurelia.leads (follow_up_key) where follow_up_key is not null;
create index if not exists leads_first_session
    on aurelia.leads (first_session_id) where first_session_id is not null;
create index if not exists leads_due_follow_up
    on aurelia.leads (follow_up_due_at)
    where lead_score = 'Warm' and follow_up_requested and follow_up_status = 'pending';

create table if not exists aurelia.marketing_subscribers (
    email text primary key check (email = lower(btrim(email)) and email <> ''),
    session_id text,
    requested_at timestamptz not null default now(),
    consent_version text not null,
    subscription_status text not null default 'pending_confirmation'
        check (subscription_status in ('pending_confirmation', 'confirmed', 'unsubscribed')),
    confirmed_at timestamptz,
    unsubscribed_at timestamptz
);

create table if not exists aurelia.knowledge_base (
    knowledge_id text primary key,
    active boolean not null default false,
    category text not null check (category in ('pricing', 'policy', 'package', 'faq')),
    title text,
    question text,
    answer text not null,
    keywords text,
    service text,
    price text,
    currency text,
    source_url text,
    priority integer not null default 0,
    updated_at timestamptz not null default now()
);

create table if not exists aurelia.error_logs (
    error_id text primary key,
    timestamp timestamptz not null default now(),
    workflow_name text,
    workflow_id text,
    failed_node text,
    error_message text,
    execution_id text,
    execution_url text,
    execution_mode text,
    retry_of text
);

do $$
begin
    if not exists (select from pg_catalog.pg_roles where rolname = 'aurelia_n8n') then
        create role aurelia_n8n nologin;
    end if;
end;
$$;

grant usage on schema aurelia to aurelia_n8n;
grant select on aurelia.knowledge_base to aurelia_n8n;
grant select, insert, update
    on aurelia.leads, aurelia.website_visits, aurelia.marketing_subscribers, aurelia.error_logs
    to aurelia_n8n;

commit;
