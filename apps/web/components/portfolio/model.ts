/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

export type Group = "backlog" | "unstarted" | "started" | "completed" | "cancelled";
export type Person = { id: string; name: string };
export type State = Person & { group: Group };
export type Column = Person & {
  kind: "text" | "choice" | "number" | "percent" | "currency" | "date";
  options: string[];
};
type Task = {
  id: string;
  project: string;
  title: string;
  number: number;
  state: string;
  group: Group;
  priority: string;
  due: string | null;
  people: Person[];
};
export type Item = Task & { key: string };
type ProjectRow = {
  id: string;
  key: string;
  title: string;
  owner: string | null;
  canManage: boolean;
  people: Person[];
  states: State[];
  cells: Record<string, string>;
};
export type Project = ProjectRow & { open: number; done: number; progress: number; tasks: Item[] };
export type ResponseData = { name: string; admin: boolean; columns: Column[]; projects: ProjectRow[]; items: Task[] };
export type PortfolioData = ReturnType<typeof normalize>;

export const pending = (i: Task) => ["started", "unstarted", "backlog"].includes(i.group);

export function normalize(data: ResponseData) {
  const people = new Map<string, Person>();
  const byProject = new Map<string, Project>();
  for (const p of data.projects) {
    for (const u of p.people) people.set(u.id, u);
    byProject.set(p.id, { ...p, tasks: [], open: 0, done: 0, progress: 0 });
  }
  const items: Item[] = [];
  for (const task of data.items) {
    const project = byProject.get(task.project);
    if (!project) continue;
    const item = { ...task, key: project.key + "-" + task.number };
    items.push(item);
    project.tasks.push(item);
    if (pending(item)) project.open++;
    if (item.group === "completed") project.done++;
  }
  const projects = [...byProject.values()];
  for (const p of projects) p.progress = Math.round((p.done * 100) / Math.max(1, p.open + p.done));
  function projectFor(item: Item) {
    const project = byProject.get(item.project);
    if (!project) throw new Error("Work item outside portfolio");
    return project;
  }
  return { ...data, projects, items, projectFor, people };
}
