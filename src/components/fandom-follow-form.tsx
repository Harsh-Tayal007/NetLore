import { updateFandomFollow } from "../app/fandom-actions";
import { FandomFollowButton } from "./fandom-follow-button";

export function FandomFollowForm({ id, title, followed, fields, compact }: {
  id: string; title: string; followed: boolean; fields: Record<string, string | undefined>; compact?: boolean;
}) {
  return <form action={updateFandomFollow}>
    <input type="hidden" name="id" value={id} />
    {Object.entries(fields).map(([name, value]) => value !== undefined && <input key={name} type="hidden" name={name} value={value} />)}
    <FandomFollowButton title={title} followed={followed} compact={compact} />
  </form>;
}
