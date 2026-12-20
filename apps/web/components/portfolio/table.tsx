/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import Link from "next/link";
import { ChevronRightOutline as Arrow, EditOutline as Edit } from "@makeplane/propel/icons";
import { StateGroupIcon as StateIcon } from "@plane/blocks/icons";
import type { Column, Project } from "./model";
import type { TableProps } from "./types";
import { Avatar, Due, ProjectName, dateText } from "./shared";
function CellValue({ column, value }: { column: Column; value?: string }) {
  if (value == null) return <span className="pf-quiet">—</span>;
  if (column.kind === "choice")
    return (
      <span className="pf-pill" data-impact={value}>
        {value}
      </span>
    );
  if (column.kind === "date") return dateText(value);
  if (column.kind === "text") return value;
  return (
    (column.kind === "currency" ? "SAR " : "") +
    Number(value).toLocaleString("en-US", { maximumFractionDigits: 4 }) +
    (column.kind === "percent" ? "%" : "")
  );
}
export function Table({ data, base, boardURL, remaining, included, setDialog, sort, setSort }: TableProps) {
  const column = data.columns.find((c) => c.id === sort.key);
  const read = (p: Project) =>
    sort.key === "owner"
      ? data.people.get(p.owner ?? "")?.name
      : column
        ? p.cells[sort.key]
        : p[sort.key as "title" | "open" | "progress"];
  // ES2022 has no toSorted. Copy before sorting to preserve the source order.
  // oxlint-disable-next-line unicorn/no-array-sort
  const rows = [...included].sort((a, b) => {
    const x = read(a),
      y = read(b);
    if (x == null || y == null) return Number(x == null) - Number(y == null);
    const diff =
      column?.kind === "choice"
        ? column.options.indexOf(String(x)) - column.options.indexOf(String(y))
        : ["number", "percent", "currency"].includes(column?.kind ?? "")
          ? Number(x) - Number(y)
          : String(x).localeCompare(String(y), "en", { numeric: true });
    return sort.asc ? diff : -diff;
  });
  function heading(key: string, label: string, col?: Column) {
    return (
      <th key={key} aria-sort={sort.key === key ? (sort.asc ? "ascending" : "descending") : "none"}>
        <button onClick={() => setSort({ key, asc: key === sort.key ? !sort.asc : true })}>
          {label}
          {sort.key === key ? (sort.asc ? " ↑" : " ↓") : ""}
        </button>
        {col && data.admin && (
          <button
            title="Edit column"
            aria-label={"Edit " + label + " column"}
            className="pf-icon"
            onClick={() => setDialog({ mode: "rename", col })}
          >
            <Edit className="size-3.5" />
          </button>
        )}
      </th>
    );
  }
  if (!rows.length)
    return <div className="pf-empty">No matching projects. Clear the search or join a project in Plane.</div>;
  return (
    <div className="pf-table-view">
      <div className="pf-grid">
        <table>
          <thead>
            <tr>
              {heading("title", "Project")}
              {heading("owner", "Owner")}
              {heading("open", "Pending")}
              {heading("progress", "Progress")}
              {data.columns.map((c) => heading(c.id, c.name, c))}
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const person = p.people.find((u) => u.id === p.owner);
              return (
                <tr key={p.id}>
                  <td>
                    <Link href={base + "projects/" + p.id + "/issues/"} title="Open project">
                      <ProjectName p={p} />
                    </Link>
                  </td>
                  <td>
                    <button
                      className="pf-owner"
                      disabled={!p.canManage}
                      aria-label={"Change owner of " + p.title}
                      onClick={() => setDialog({ mode: "owner", p, person })}
                    >
                      <Avatar person={person} />
                      {person?.name}
                      {p.canManage && <Arrow className="size-3.5 rotate-90 text-tertiary" />}
                    </button>
                  </td>
                  <td>
                    <Link
                      className="pf-link"
                      aria-label={p.open + " pending in " + p.title}
                      href={boardURL + "?project=" + p.id + "&pending=1"}
                    >
                      {p.open}
                      <Arrow className="size-3.5" />
                    </Link>
                  </td>
                  <td>
                    <div
                      className="pf-progress"
                      title={p.done + " completed out of " + (p.open + p.done) + " non-cancelled tasks"}
                    >
                      <span>
                        <i style={{ width: p.progress + "%" }} />
                      </span>
                      {p.progress}%
                    </div>
                  </td>
                  {data.columns.map((col) => (
                    <td key={col.id}>
                      <button
                        disabled={!p.canManage}
                        className="pf-cell"
                        aria-label={"Edit " + col.name + " for " + p.title}
                        onClick={() => setDialog({ mode: "cell", col, p })}
                      >
                        <CellValue column={col} value={p.cells[col.id]} />
                      </button>
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="pf-section">
        <h2>Upcoming &amp; overdue</h2>
        <Link className="pf-link" href={boardURL + "?pending=1"}>
          All pending work
          <Arrow className="size-3.5" />
        </Link>
      </div>
      <div className="pf-grid">
        {!remaining.length ? (
          <p className="pf-empty">No pending work</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Work item</th>
                <th>Project</th>
                <th>Assignee</th>
                <th>Due date</th>
              </tr>
            </thead>
            <tbody>
              {remaining.slice(0, 5).map((i) => (
                <tr key={i.id}>
                  <td>
                    <Link className="pf-work" href={base + "browse/" + i.key + "/"}>
                      <span className="pf-code">{i.key}</span>
                      <StateIcon stateGroup={i.group} size="sm" />
                      {i.title}
                    </Link>
                  </td>
                  <td>
                    <ProjectName p={data.projectFor(i)} />
                  </td>
                  <td>
                    <span className="pf-inline">
                      {i.people.length > 0 && <Avatar person={i.people[0]} />}
                      {i.people.map((u) => u.name).join(", ") || "Unassigned"}
                    </span>
                  </td>
                  <td>
                    <Due item={i} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
