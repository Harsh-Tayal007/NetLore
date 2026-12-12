import { Icon } from "./icon";

export function Avatar({ name }: { name?: string }) {
  const words = name?.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu) ?? [];
  const initials = words.slice(0, 2).map((word) => [...word][0]).join("").toLocaleUpperCase("en");
  return <span className="avatar" aria-hidden="true">{initials || <Icon name="account" size={16} />}</span>;
}
