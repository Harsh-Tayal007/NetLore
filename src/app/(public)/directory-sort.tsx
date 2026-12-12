"use client";

import type { DirectoryOrder } from "../../modules/directory/input";
import { Select } from "../../components/ui/select";

export function DirectorySort({ order }: { order: DirectoryOrder }) {
  return <label className="directory-sort-field">
    <span>Sort</span>
    <Select name="sort" defaultValue={order} onChange={(event) => event.currentTarget.form?.requestSubmit()}>
      <option value="directory">Directory order</option>
      <option value="recent">Recently published</option>
    </Select>
  </label>;
}
