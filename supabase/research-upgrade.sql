-- Parallel Studio research update. Run in Supabase SQL Editor once before deploying.
-- Existing pass rows deliberately retain their original status and score.
begin;
create table if not exists studio.upload_chunks(language text not null references studio.projects, upload_id uuid not null, seq integer not null, content text not null, created_at timestamptz not null default now(), primary key(language,upload_id,seq));
revoke all on studio.upload_chunks from public,anon,authenticated;
alter table studio.projects add column if not exists ira_threshold double precision not null default 0.65 check(ira_threshold between 0 and 1);
alter table studio.attempts add column if not exists threshold double precision not null default 0.65 check(threshold between 0 and 1);
alter table studio.annotations add column if not exists flag_reason text check (char_length(flag_reason)<=1000);
alter table studio.annotations alter column confidence drop not null;
alter table studio.annotations drop constraint if exists annotations_status_check,
 drop constraint if exists annotations_scoring_check;
alter table studio.annotations add constraint annotations_status_check check (status in ('pass','annotated','flagged','no_error','discarded')),
 add constraint annotations_scoring_check check ((status='discarded' and confidence is null) or (status<>'discarded' and confidence is not null and confidence between 1 and 100));
create index if not exists studio_history_pair on studio.history(pair_id);
create index if not exists studio_samples_pair on studio.samples(pair_id);
create index if not exists studio_annotations_pair on studio.annotations(pair_id);
commit;
