/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState, useEffect, useRef } from "react";
import type { FormEvent } from "react";
import { Button } from "@makeplane/propel/components/button";
import type { EditorProps } from "./types";
const types = {
  text: "Text",
  choice: "Dropdown",
  number: "Number",
  percent: "Percentage",
  currency: "Currency (SAR)",
  date: "Date",
};
export function Editor({ dialog, setDialog, save, busy, setState }: EditorProps) {
  const { mode, col, p, person, item, states } = dialog,
    ref = useRef<HTMLDialogElement>(null);
  const [kind, setKind] = useState("text"),
    [closed, setClosed] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.showModal();
    node.querySelector<HTMLElement>("select,input")?.focus();
    return () => node.close();
  }, []);
  const owners = p?.people.filter((u) => u.id !== p.owner) ?? [];
  const labels = {
    add: ["Add column", "Add column"],
    rename: ["Edit column", "Save changes"],
    remove: ["Delete column?", "Delete column"],
    cell: [p?.title ?? "Edit value", "Save"],
    owner: ["Change project owner", "Change owner"],
    move: ["Move " + item?.key, "Move task"],
  };
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const v = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    setError("");
    try {
      if (mode === "move") return await setState(item, v.state);
      if (mode === "owner")
        return await save(
          { action: mode, project: p.id, owner: v.owner, previous: p.owner || "", closed },
          "Owner and task assignments updated"
        );
      if (mode === "cell")
        return await save(
          {
            action: mode,
            project: p.id,
            column: col.id,
            previous: p.cells[col.id] ?? null,
            value: v.value,
          },
          "Saved " + col.name
        );
      await save(
        { action: mode, column: col?.id, name: v.name, kind, options: v.options?.split(",") },
        { add: "Column added", remove: "Column removed", rename: "Column renamed" }[mode]
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    }
  }
  return (
    <dialog
      className="pf-dialog"
      ref={ref}
      aria-labelledby="pf-caption"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) setDialog(null);
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <form onSubmit={submit}>
        <h2 id="pf-caption">{labels[mode][0]}</h2>
        {["add", "rename"].includes(mode) && (
          <label>
            Column name
            <input name="name" placeholder="e.g. Department" required maxLength={48} defaultValue={col?.name} />
          </label>
        )}
        {mode === "add" && (
          <>
            <label>
              Type
              <select name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
                {Object.entries(types).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            {kind === "choice" && (
              <label>
                Options, separated by commas
                <input name="options" required placeholder="High, Medium, Low" />
              </label>
            )}
          </>
        )}
        {mode === "rename" && <p>{types[col.kind]}</p>}
        {mode === "remove" && (
          <p>
            This permanently removes <strong>{col.name}</strong> and its values across the workspace.
          </p>
        )}
        {mode === "cell" && (
          <label>
            {col.name}
            {col.kind === "percent" ? " (%)" : col.kind === "currency" ? " (SAR)" : ""}
            {col.kind === "choice" ? (
              <select name="value" defaultValue={p.cells[col.id] ?? ""}>
                <option value="">No value</option>
                {col.options.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            ) : (
              <input
                type={["date", "text"].includes(col.kind) ? col.kind : "number"}
                step={col.kind === "date" ? 1 : "any"}
                maxLength={500}
                name="value"
                defaultValue={p.cells[col.id] ?? ""}
              />
            )}
          </label>
        )}
        {mode === "owner" && (
          <>
            <p>
              {p.title} · {person?.name || "Unassigned"}
            </p>
            <label>
              New owner
              <select name="owner" required defaultValue="">
                <option value="">Select a team member</option>
                {owners.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </label>
            {!owners.length ? (
              <p>Add a contributor to this project first.</p>
            ) : (
              <>
                <div className="pf-preview">
                  The new owner will replace all assignees on{" "}
                  <b>{closed ? p.tasks.length + " work items" : p.open + " pending work items"}</b>, including
                  unassigned work, and become the default assignee for new work.
                </div>
                <label className="pf-check">
                  <input type="checkbox" checked={closed} onChange={(e) => setClosed(e.target.checked)} />
                  Include completed and cancelled tasks ({p.tasks.length - p.open})
                </label>
                <p>Archived tasks and drafts are excluded.</p>
              </>
            )}
          </>
        )}
        {mode === "move" && (
          <>
            <p>{item.title}</p>
            <label>
              Destination state
              <select name="state" defaultValue={states.some((s) => s.id === item.state) ? item.state : states[0].id}>
                {states.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="pf-actions">
          {mode === "rename" && (
            <button
              type="button"
              className="pf-late"
              disabled={busy}
              onClick={() => setDialog({ mode: "remove", col })}
            >
              Delete column
            </button>
          )}
          <Button
            stretch="auto"
            type="button"
            variant="secondary"
            size="md"
            label="Cancel"
            disabled={busy}
            onClick={() => setDialog(null)}
          />
          <Button
            stretch="auto"
            type="submit"
            variant={mode === "remove" ? "danger" : "primary"}
            size="md"
            label={labels[mode][1]}
            loading={busy}
            disabled={mode === "owner" && !owners.length}
          />
        </div>
      </form>
    </dialog>
  );
}
