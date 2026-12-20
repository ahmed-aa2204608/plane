/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { RefObject } from "react";
import type { Column, Person, State, Item, Project, PortfolioData } from "./model";

export type Dialog =
  | { mode: "add"; col?: never; p?: never; person?: never; item?: never; states?: never }
  | { mode: "rename" | "remove"; col: Column; p?: never; person?: never; item?: never; states?: never }
  | { mode: "owner"; p: Project; person?: Person; col?: never; item?: never; states?: never }
  | { mode: "cell"; p: Project; col: Column; person?: never; item?: never; states?: never }
  | { mode: "move"; item: Item; states: State[]; p?: never; person?: never; col?: never };
export type SetDialog = (dialog: Dialog | null) => void;
export type Sort = { key: string; asc: boolean };
export type Drag = {
  item: Item;
  card: HTMLElement;
  rect: DOMRect;
  x: number;
  y: number;
  pointer: number;
  ghost?: HTMLElement;
  over?: HTMLElement | null;
};
export type Mutation = Record<string, unknown>;
export type Move = (item: Item, group?: string) => void;
export type TableProps = {
  data: PortfolioData;
  base: string;
  boardURL: string;
  remaining: Item[];
  included: Project[];
  setDialog: SetDialog;
  sort: Sort;
  setSort: (sort: Sort) => void;
};
export type BoardProps = {
  data: PortfolioData;
  items: Item[];
  base: string;
  move: Move;
  open: boolean;
  busy: boolean;
  dragging: RefObject<Drag | null>;
};
export type EditorProps = {
  dialog: Dialog;
  setDialog: SetDialog;
  busy: boolean;
  save: (body: Mutation, msg: string) => Promise<void>;
  setState: (item: Item, state: string) => Promise<void> | void;
};
