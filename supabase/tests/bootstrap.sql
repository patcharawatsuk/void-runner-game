-- ONLY for an empty, disposable PostgreSQL cluster; never run on Supabase.
create role anon nologin;
create role authenticated nologin;
grant usage on schema public to authenticated, anon;
