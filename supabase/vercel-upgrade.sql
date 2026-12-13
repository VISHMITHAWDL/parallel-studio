create table if not exists studio.upload_chunks(language text not null references studio.projects, upload_id uuid not null, seq integer not null, content text not null, created_at timestamptz not null default now(), primary key(language,upload_id,seq));
revoke all on studio.upload_chunks from public,anon,authenticated;
