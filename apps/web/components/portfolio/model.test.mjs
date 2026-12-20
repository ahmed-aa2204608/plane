/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { deepStrictEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { normalize, pending } from "./model.ts";

const projects = ["ALPHA", "BETA"].map((key) => ({
  key,
  id: key,
  title: key,
  owner: null,
  cells: {},
  people: [],
  states: [],
  canManage: true,
}));
const task = (project, number, group) => ({
  project,
  number,
  group,
  title: "Task",
  id: project + number,
  state: group,
  people: [],
  priority: "none",
  due: null,
});

test("projects share the board but keep separate counts and item keys", () => {
  const data = normalize({
    name: "Test",
    admin: true,
    projects,
    columns: [],
    items: [
      task("ALPHA", 1, "backlog"),
      task("ALPHA", 2, "unstarted"),
      task("ALPHA", 3, "started"),
      task("ALPHA", 4, "completed"),
      task("ALPHA", 5, "cancelled"),
      task("BETA", 1, "started"),
    ],
  });
  deepStrictEqual(
    data.items.filter(pending).map((item) => item.key),
    ["ALPHA-1", "ALPHA-2", "ALPHA-3", "BETA-1"]
  );
  deepStrictEqual(
    data.projects.map(({ open, progress }) => [open, progress]),
    [
      [3, 25],
      [1, 0],
    ]
  );
  equal(data.projectFor(data.items[5]).key, "BETA");
});

test("empty projects have zero progress and out-of-scope tasks are excluded", () => {
  const data = normalize({ name: "Test", admin: false, projects, columns: [], items: [task("OTHER", 1, "started")] });
  equal(data.items.length, 0);
  equal(data.projects[0].progress, 0);
});
