/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState, useCallback, useEffect, useRef } from "react";
import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@makeplane/propel/components/button";
import {
  TableOutline as TableIcon,
  ViewsOutline as BoardIcon,
  SearchOutline as Search,
  RefreshOutline as Refresh,
} from "@makeplane/propel/icons";
import { API_BASE_URL } from "@plane/constants";
import { Breadcrumbs as Breadcrumb } from "@plane/blocks/breadcrumb";
import { Header } from "@plane/blocks/layout";
import { useTranslation } from "@plane/i18n";
import { useProject } from "@/hooks/store/use-project";
import { AppHeader as WorkspaceHeader } from "@/components/core/app-header";
import { ContentWrapper as Content } from "@/components/core/content-wrapper";
import { BreadcrumbLink } from "@/components/common/breadcrumb-link";
import { CountChip } from "@/components/common/count-chip";
import type { Item, PortfolioData, ResponseData } from "./model";
import { pending, normalize } from "./model";
import type { Dialog, Mutation, Drag } from "./types";
import { Board } from "./board";
import { Table } from "./table";
import { Editor } from "./editor";
// oxlint-disable-next-line import/no-unassigned-import
import "./portfolio.css";

async function api<T = void>(url: string, body: Mutation | null, method = "POST", signal?: AbortSignal): Promise<T> {
  const res = await fetch(API_BASE_URL + url, {
    credentials: "include",
    cache: "no-store",
    signal,
    ...(body ? { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || (!json && method === "GET"))
    throw Error(
      json?.detail ||
        Object.values(json || {})
          .flat()
          .join(" ") ||
        "Could not load this workspace. Try refreshing."
    );
  return json;
}
function PortfolioPage() {
  const { workspaceSlug } = useParams(),
    pathname = usePathname();
  const board = pathname.replace(/\/$/, "").endsWith("/portfolio/board");
  return <WorkspacePortfolio key={workspaceSlug} slug={workspaceSlug ?? ""} board={board} />;
}
export default PortfolioPage;
function WorkspacePortfolio({ slug, board }: { slug: string; board: boolean }) {
  const { t } = useTranslation();
  const router = useRouter(),
    params = useSearchParams(),
    store = useProject();
  const base = "/" + encodeURIComponent(slug) + "/",
    tableURL = base + "portfolio/",
    boardURL = tableURL + "board/",
    endpoint = "/api/portfolio" + base;
  const [data, setData] = useState<PortfolioData | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [search, setSearch] = useState(""),
    [dialog, setDialog] = useState<Dialog | null>(null),
    [notice, setNotice] = useState("");
  const [sort, setSort] = useState({ key: "title", asc: true });
  const active = useRef<AbortController | null>(null),
    last = useRef(""),
    mounted = useRef(false),
    dragging = useRef<Drag | null>(null);
  const project = params.get("project") || "",
    assignee = params.get("person") || "",
    open = params.has("pending");
  const navigateFilter = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    router.replace(boardURL + (next.size ? "?" + next : ""));
  };
  const load = useCallback(async () => {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    try {
      const result = await api<ResponseData>(endpoint, null, "GET", controller.signal);
      if (controller.signal.aborted || !mounted.current) return;
      const fingerprint = JSON.stringify(result);
      if (fingerprint !== last.current) {
        setData(normalize(result));
        last.current = fingerprint;
      }
      setError("");
    } catch (e) {
      if (!controller.signal.aborted && mounted.current) {
        setError(e instanceof Error ? e.message : "Request failed");
        setData(null);
        last.current = "";
      }
    } finally {
      if (active.current === controller) active.current = null;
    }
  }, [endpoint]);
  useEffect(() => {
    mounted.current = true;
    load();
    return () => {
      mounted.current = false;
      active.current?.abort();
    };
  }, [load]);
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden && !busy && !dialog && !active.current && !dragging.current) load();
    };
    const id = setInterval(refresh, 15000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", refresh);
    };
  }, [busy, dialog, load]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3500);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    setSearch("");
    setDialog(null);
    document.title = (board ? "Portfolio board" : "Portfolio") + " · " + (data?.name || "Plane");
  }, [board, data?.name]);
  async function save(body: Mutation, msg: string, url = endpoint, method = "POST") {
    if (busy) return;
    setBusy(true);
    try {
      await api(url, body, method);
      if (body.action === "owner") {
        // Refresh Plane's shared project store for subsequent visits to Projects and Settings.
        Promise.resolve(store.fetchProjects(slug)).catch(() => {});
      }
      if (!mounted.current) return;
      if (body.action === "remove" && body.column === sort.key) setSort({ key: "title", asc: true });
      setDialog(null);
      setNotice(msg);
      await load();
    } catch (e) {
      if (mounted.current) {
        if (dialog) throw e;
        else setNotice(e instanceof Error ? e.message : "Request failed");
      }
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  function setState(i: Item, state: string) {
    if (!data) return;
    if (i.state === state) {
      setDialog(null);
      return;
    }
    const dest = data.projectFor(i).states.find((s) => s.id === state);
    return save(
      { state },
      i.key + " moved to " + (dest?.name ?? "new state"),
      "/api/workspaces/" + encodeURIComponent(slug) + "/projects/" + i.project + "/issues/" + i.id + "/",
      "PATCH"
    );
  }
  function move(item: Item, group?: string) {
    if (!data) return;
    const states = data.projectFor(item).states.filter((s) => !group || s.group === group);
    if (!states.length) return setNotice("This project has no state in that column.");
    if (group && states.length === 1) return setState(item, states[0].id);
    setDialog({ mode: "move", item, states });
  }
  const match = (text: string) => text.toLowerCase().includes(search.trim().toLowerCase());
  const included =
    data?.projects.filter((p) =>
      match([p.title, p.key, data.people.get(p.owner ?? "")?.name, ...Object.values(p.cells)].join(" "))
    ) || [];
  const ids = new Set(included.map((p) => p.id));
  const items =
    data?.items.filter((i) =>
      board
        ? (!project || i.project === project) &&
          (!assignee || (assignee === "none" ? !i.people.length : i.people.some((u) => u.id === assignee))) &&
          (!open || pending(i)) &&
          match([i.key, i.title, data.projectFor(i).title, ...i.people.map((u) => u.name)].join(" "))
        : ids.has(i.project)
    ) || [];
  const remaining = items.filter(pending),
    late = remaining.filter((i) => i.due && i.due < new Date().toLocaleDateString("sv-SE"));
  const header = (
    <Header>
      <Header.LeftItem>
        <div className="flex items-center gap-2.5">
          <Breadcrumb>
            <Breadcrumb.Item
              component={
                <BreadcrumbLink
                  label={t("sidebar.portfolio")}
                  href={board ? tableURL : undefined}
                  icon={<TableIcon className="size-4 text-tertiary" />}
                />
              }
            />
            {board && (
              <Breadcrumb.Item
                component={<BreadcrumbLink label="Board" icon={<BoardIcon className="size-4 text-tertiary" />} />}
              />
            )}
          </Breadcrumb>
          {data && <CountChip count={board ? items.length : included.length} />}
        </div>
      </Header.LeftItem>
      <Header.RightItem>
        <div className="pf-switch">
          <Link
            href={tableURL}
            aria-current={!board ? "page" : undefined}
            title="Table layout"
            aria-label="Portfolio table"
          >
            <TableIcon className="size-4" />
            <span>Table</span>
          </Link>
          <Link
            href={boardURL}
            aria-current={board ? "page" : undefined}
            title="Board layout"
            aria-label="Portfolio board"
          >
            <BoardIcon className="size-4" />
            <span>Board</span>
          </Link>
        </div>
        <button className="pf-icon" aria-label="Refresh portfolio" title="Refresh" disabled={busy} onClick={load}>
          <Refresh className="size-4" />
        </button>
        {!board && data?.admin && (
          <Button
            stretch="auto"
            variant="primary"
            size="md"
            label="Add column"
            onClick={() => setDialog({ mode: "add" })}
          />
        )}
      </Header.RightItem>
    </Header>
  );
  return (
    <>
      <WorkspaceHeader header={header} />
      <Content className="pf-content">
        <div className="pf-shell">
          {error ? (
            <div className="pf-empty" role="alert">
              {error}{" "}
              <button className="pf-link" onClick={load}>
                Retry
              </button>
            </div>
          ) : !data ? (
            <div className="pf-empty">Loading portfolio…</div>
          ) : (
            <>
              <div className="pf-toolbar">
                <label className="pf-search">
                  <Search className="size-4" />
                  <input
                    type="search"
                    aria-label="Search portfolio"
                    placeholder={board ? "Search work items" : "Search projects"}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </label>
                {board && (
                  <>
                    <select
                      aria-label="Filter projects"
                      value={project}
                      onChange={(e) => navigateFilter("project", e.target.value)}
                    >
                      <option value="">All projects</option>
                      {data.projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Filter assignees"
                      value={assignee}
                      onChange={(e) => navigateFilter("person", e.target.value)}
                    >
                      <option value="">All assignees</option>
                      <option value="none">Unassigned</option>
                      {[...data.people.values()].map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <label className="pf-check">
                      <input
                        type="checkbox"
                        checked={open}
                        onChange={(e) => navigateFilter("pending", e.target.checked ? "1" : "")}
                      />
                      Pending only
                    </label>
                  </>
                )}
                <div className="pf-metrics">
                  <span>{remaining.length} pending</span>
                  <span>{late.length} overdue</span>
                  {!open && <span>{items.filter((p) => p.group === "completed").length} completed</span>}
                </div>
              </div>
              {board ? (
                <Board {...{ data, items, base, move, open, busy, dragging }} />
              ) : (
                <Table {...{ data, base, boardURL, remaining, included, setDialog, sort, setSort }} />
              )}
            </>
          )}
          {dialog && <Editor {...{ dialog, setDialog, save, busy, setState }} />}
          {notice && (
            <div className="pf-toast" role="status">
              {notice}
            </div>
          )}
        </div>
      </Content>
    </>
  );
}
