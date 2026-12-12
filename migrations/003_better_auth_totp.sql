-- Generated against 0C with better-auth 1.7.29. One factor row per account.
alter table "auth_user" add column "two_factor_enabled" boolean default false;

create table "auth_two_factor" ("id" text not null primary key, "secret" text not null, "backup_codes" text not null, "user_id" text not null references "auth_user" ("id") on delete cascade, "verified" boolean, "failed_verification_count" integer, "locked_until" timestamptz);

create index "auth_two_factor_secret_idx" on "auth_two_factor" ("secret");
create unique index "auth_two_factor_user_id_idx" on "auth_two_factor" ("user_id");

GRANT SELECT, INSERT, UPDATE, DELETE ON public.auth_two_factor TO netlore_runtime;
