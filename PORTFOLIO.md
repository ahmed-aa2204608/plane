# Workspace portfolio

This branch extends Plane Community Edition v1.5.2. Both views run inside the Plane web application and use the same project and work item records as the standard views.

## Use the views

- Open **Workspace → Portfolio**. Select a pending count to see that project's open work. Select a project name to open its work items in Plane.
- Workspace admins can add text, number, percentage, SAR currency, date or dropdown columns. Select a cell to edit it. Removing a column deletes its values across the workspace.
- Select **Portfolio board** to see work from joined projects. Filter by project, assignee or pending status. Drag a card to change state or use its menu to choose a specific project state. Open a card title to visit the original work item.
- The portfolio refreshes on focus and every 15 seconds while visible and idle. The board groups states by Plane's five workflow groups. Progress excludes cancelled work.

### Owner changes

Setting a different project lead replaces **all assignees** on backlog, unstarted and started work, including unassigned work. The lead becomes the default assignee. The portfolio dialog optionally includes completed and cancelled tasks. Drafts, triage and archived work are excluded.

Changing the lead in Project Settings also triggers pending reassignment. Clearing a lead preserves assignments. Selecting the old owner again reassigns pending work to that owner and cannot restore each person's previous tasks. The operation records activity without sending individual assignment notifications.

The portfolio only lists projects where the current user is an active contributor or admin. Edits to project values and ownership require project or workspace admin access. The board uses the normal work item update API.

## Build and upgrade

Use the repository's standard development setup with this branch checked out. Build both the [web app](apps/web/components/portfolio) and [Django backend](apps/api/plane/portfolio) from source. Use the same backend build for the API, workers and migrator. Run Django migrations before starting services. The registered `portfolio.0001_initial` migration is compatible with the earlier portfolio extension's column and cell tables.

For an existing installation, back up PostgreSQL and uploaded files first. Restore to an isolated deployment and remove any old frontend or backend file overrides there. Keep the database and environment settings private. No seed step is needed for restored data.

On Windows, use WSL or a checkout with working Git symbolic links. The tracked `packages/i18n/locales` link must resolve to `packages/i18n/src/locales` before bundling the web app.

## Checks

From the repository root with dependencies installed and Node 24, run

```sh
pnpm turbo run build --filter=web
pnpm --filter web run check:types
pnpm --filter @plane/i18n run sync:check
node --test apps/web/components/portfolio/model.test.mjs
```

From the configured API environment with a test database, run

```sh
python manage.py check
python manage.py makemigrations --check --dry-run
python manage.py test plane.portfolio
```

The portfolio reads the accessible work items in one request. Test with representative data volumes before deploying to a large workspace. The new sidebar labels are localized. Most portfolio-specific controls currently use English.
