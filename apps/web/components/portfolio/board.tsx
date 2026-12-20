/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useRef, useEffect } from "react";
import type { CSSProperties, PointerEvent as PointerDown } from "react";
import Link from "next/link";
import { MoreHorizontalOutline as More, UserOutline as UserIcon } from "@makeplane/propel/icons";
import { StateGroupIcon as StateIcon } from "@plane/blocks/icons";
import type { Group, Item } from "./model";
import type { BoardProps } from "./types";
import { Avatar, Due, ProjectName } from "./shared";
const groups = {
  backlog: "Backlog",
  unstarted: "Todo",
  started: "In Progress",
  completed: "Done",
  cancelled: "Cancelled",
};
export function Board({ data, items, base, move, open, busy, dragging }: BoardProps) {
  const scroller = useRef<HTMLDivElement>(null),
    moveRef = useRef(move);
  moveRef.current = move;
  const lanes = Object.entries(groups).slice(0, open ? 3 : 5);
  function start(e: PointerDown<HTMLElement>, item: Item) {
    if (e.button !== 0 || busy || !e.isPrimary || (e.target instanceof Element && e.target.closest("button"))) return;
    const card = e.currentTarget;
    dragging.current = {
      item,
      card,
      x: e.clientX,
      y: e.clientY,
      rect: card.getBoundingClientRect(),
      pointer: e.pointerId,
    };
  }
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const lane = (e: PointerEvent) => document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>(".pf-lane");
    function track(e: PointerEvent) {
      if (!el) return;
      const d = dragging.current;
      if (!d || d.pointer !== e.pointerId) return;
      if (!d.ghost) {
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
        d.card.setPointerCapture(e.pointerId);
        d.ghost = d.card.cloneNode(true) as HTMLElement;
        d.ghost.inert = true;
        d.ghost.classList.add("pf-floating");
        d.ghost.style.width = d.rect.width + "px";
        el.closest(".pf-shell")?.append(d.ghost);
        d.card.classList.add("pf-lifted");
      }
      d.ghost.style.transform =
        "translate(" + (e.clientX - d.x + d.rect.left) + "px," + (e.clientY - d.y + d.rect.top) + "px) rotate(2deg)";
      const bounds = el.getBoundingClientRect();
      if (e.clientX > bounds.right - 35) el.scrollLeft += 16;
      if (e.clientX < bounds.left + 35) el.scrollLeft -= 16;
      d.over?.classList.remove("pf-over");
      d.over = lane(e);
      d.over?.classList.add("pf-over");
    }
    function finish(e?: Event) {
      const d = dragging.current;
      if (!d || (e instanceof PointerEvent && d.pointer !== e.pointerId)) return;
      dragging.current = null;
      if (!d.ghost) return;
      d.ghost.remove();
      d.card.classList.remove("pf-lifted");
      d.over?.classList.remove("pf-over");
      if (!(e instanceof PointerEvent) || e.type !== "pointerup") return;
      const group = lane(e)?.dataset.group;
      if (group && group !== d.item.group) moveRef.current(d.item, group);
    }
    const cancel = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
    };
    const abort = new AbortController(),
      options = { signal: abort.signal };
    document.addEventListener("pointermove", track, options);
    document.addEventListener("pointerup", finish, options);
    document.addEventListener("pointercancel", finish, options);
    document.addEventListener("keydown", cancel, options);
    window.addEventListener("blur", finish, options);
    return () => {
      abort.abort();
      finish();
    };
  }, [dragging]);
  return (
    <div ref={scroller} className="pf-board" style={{ "--lanes": lanes.length } as CSSProperties}>
      {lanes.map(([g, title]) => {
        const tasks = items.filter((i) => i.group === g);
        return (
          <section key={g} className="pf-lane" data-group={g}>
            <h2>
              <StateIcon stateGroup={g as Group} size="sm" />
              {title}
              <span>{tasks.length}</span>
            </h2>
            <div className="pf-stack">
              {tasks.length === 0 && <p className="pf-quiet">No work items</p>}
              {tasks.map((i) => {
                const p = data.projectFor(i);
                return (
                  <article key={i.id} className="pf-card" onPointerDown={(e) => start(e, i)}>
                    <div className="pf-row">
                      <ProjectName p={p} />
                      <button
                        className="pf-icon"
                        aria-label={"Move " + i.key}
                        title="Move work item"
                        onClick={() => move(i)}
                      >
                        <More className="size-4" />
                      </button>
                    </div>
                    <Link href={base + "browse/" + i.key + "/"} className="pf-title" draggable={false}>
                      <span className="pf-code">{i.key}</span>
                      {i.title}
                    </Link>
                    {p.states.filter((s) => s.group === g).length > 1 && (
                      <span className="pf-quiet">{p.states.find((s) => s.id === i.state)?.name}</span>
                    )}
                    <div className="pf-meta">
                      {i.priority !== "none" && (
                        <span className="pf-priority" data-priority={i.priority}>
                          {i.priority}
                        </span>
                      )}
                      {i.due && <Due item={i} />}
                      <span className="pf-avatars">
                        {i.people.length ? (
                          i.people.map((u) => <Avatar key={u.id} person={u} />)
                        ) : (
                          <span className="pf-unassigned" title="Unassigned" role="img" aria-label="Unassigned">
                            <UserIcon className="size-3.5" />
                          </span>
                        )}
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
