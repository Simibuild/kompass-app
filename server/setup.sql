-- Im Supabase Dashboard unter "SQL Editor" ausführen. Am besten in einem EIGENEN Projekt, nicht im Leads-CRM.

create table if not exists kompass_subscription (
  id int primary key default 1 check (id = 1),
  subscription jsonb not null,
  updated_at timestamptz default now()
);

create table if not exists kompass_queue (
  id bigserial primary key,
  fire_at timestamptz not null,
  body text not null,
  sent boolean not null default false
);
create index if not exists kompass_queue_due on kompass_queue (sent, fire_at);

-- RLS an, keine Policies: nur die Edge Function (Service Role) kommt dran.
alter table kompass_subscription enable row level security;
alter table kompass_queue enable row level security;

-- Jede Minute prüfen, ob etwas fällig ist.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'kompass-tick',
  '* * * * *',
  $$
  select net.http_post(
    url := 'https://DEIN-PROJEKT.supabase.co/functions/v1/kompass',
    headers := '{"Content-Type": "text/plain"}'::jsonb,
    body := '{"action":"tick","token":"DEIN_KOMPASS_TOKEN"}'
  );
  $$
);
