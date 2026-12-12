import type { Generated } from "kysely";
import type { IdentityObservation, MutualAccountInput, MutualDetails } from "./input";

type Owner = { owner_id: string };
type WithContact = Owner & { contact_id: string };

export type MutualTables = {
  mutual_contact: Owner & MutualDetails & { id: Generated<string>; creator_slug: string | null;
    archived_at: Generated<Date | null>; import_origin: Generated<string | null>;
    version: Generated<number>; created_at: Generated<Date>; updated_at: Generated<Date> };
  mutual_account: WithContact & MutualAccountInput & { id: Generated<string>; is_primary: Generated<boolean> };
  mutual_circle: Owner & { id: Generated<string>; name: string };
  mutual_circle_member: WithContact & { circle_id: string };
  mutual_tag: Owner & { id: Generated<string>; name: string; lookup: string };
  mutual_tag_assignment: WithContact & { tag_id: string };
  mutual_fandom: WithContact & { fandom_id: string };
  mutual_bookmark: WithContact & { bookmark_id: string };
  mutual_identity_observation: WithContact & IdentityObservation & {
    id: Generated<string>; account_id: string | null; recorded_at: Generated<Date>; changed_fields: Generated<string[]>;
  };
  mutual_reminder: WithContact & { id: Generated<string>; title: string; due_at: Date;
    state: Generated<"scheduled" | "completed" | "dismissed" | "cancelled">; created_at: Generated<Date> };
  creator_catalog: { slug: string; title: string };
};

