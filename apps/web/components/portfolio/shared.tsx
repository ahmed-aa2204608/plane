/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { CSSProperties } from "react";
import { observer } from "mobx-react";
import { CalendarOutline as Calendar } from "@makeplane/propel/icons";
import { Logo } from "@plane/blocks/emoji-icon-picker";
import { useProject } from "@/hooks/store/use-project";
import type { Person, Item, Project } from "./model";
import { pending } from "./model";
export const dateText = (d: string | null) =>
  d
    ? new Date(d + "T12:00:00").toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        ...(d.slice(0, 4) !== String(new Date().getFullYear()) ? { year: "numeric" } : {}),
      })
    : "—";
export function Due({ item }: { item: Item }) {
  return (
    <span
      className={
        "pf-date " + (item.due && pending(item) && item.due < new Date().toLocaleDateString("sv-SE") ? "pf-late" : "")
      }
      title={item.due || "No due date"}
    >
      {item.due && <Calendar className="size-3.5" />}
      {dateText(item.due)}
    </span>
  );
}
export function Avatar({ person }: { person?: Person }) {
  if (!person) return <span className="pf-quiet">Unassigned</span>;
  return (
    <span
      aria-label={person.name}
      title={person.name}
      className="pf-avatar"
      style={{ "--h": parseInt(person.id.slice(-4), 16) % 360 } as CSSProperties}
    >
      {person.name
        .trim()
        .split(/\s+/)
        .map((s) => s[0])
        .join("")
        .slice(0, 2)
        .toUpperCase()}
    </span>
  );
}
export const ProjectName = observer(function ProjectName({ p }: { p: Project }) {
  const store = useProject();
  const logo = store.getProjectById(p.id)?.logo_props;
  return (
    <span className="pf-project">
      {logo ? <Logo logo={logo} size={16} /> : <span className="pf-code">{p.key}</span>}
      {p.title}
    </span>
  );
});
