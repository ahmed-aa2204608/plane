# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Plane Project.save hook. Keep the lead and the assignment changes in one transaction."""

from functools import wraps


def on_lead_change(save):
    @wraps(save)
    def wrapped(project, *args, **kwargs):
        from django.db import transaction
        from rest_framework.exceptions import ValidationError
        from plane.db.models import Project, ProjectMember, WorkspaceMember

        fields = kwargs.get("update_fields")
        if fields is not None:
            fields = kwargs["update_fields"] = set(fields)
        if (
            project._state.adding
            or "project_lead_id" in project.get_deferred_fields()
            or (fields is not None and not fields.intersection({"project_lead", "project_lead_id"}))
        ):
            return save(project, *args, **kwargs)
        include_closed = kwargs.pop("portfolio_include_closed", False)
        actor = kwargs.pop("portfolio_actor", None)
        with transaction.atomic():
            previous = Project.all_objects.select_for_update().only("project_lead_id").get(pk=project.pk)
            lead = project.project_lead_id
            if previous.project_lead_id == lead:
                return save(project, *args, **kwargs)
            if (
                "project_lead_id" in project.old_values
                and project.old_values["project_lead_id"] != previous.project_lead_id
            ):
                raise ValidationError("The project lead has changed. Refresh and try again.")
            if lead is None:
                # Clearing the point of contact should never remove people's assignments.
                return save(project, *args, **kwargs)
            if not (
                ProjectMember.objects.filter(
                    project=project,
                    member_id=lead,
                    is_active=True,
                    member__is_active=True,
                    member__is_bot=False,
                    role__gte=15,
                ).exists()
                and WorkspaceMember.objects.filter(
                    workspace_id=project.workspace_id, member_id=lead, is_active=True, role__gte=15
                ).exists()
            ):
                raise ValidationError({"project_lead": "Choose an active contributor on this project."})
            project.default_assignee_id = lead
            if fields is not None:
                fields.add("default_assignee")
            result = save(project, *args, **kwargs)
            reassign(project, actor or project.updated_by_id, include_closed)
            return result

    return wrapped


def reassign(project, actor_id, include_closed=False):
    from django.utils import timezone
    from plane.db.models import Issue, IssueActivity, IssueAssignee

    items = Issue.issue_objects.select_for_update(of=("self",)).filter(
        project=project, workspace_id=project.workspace_id, deleted_at__isnull=True
    )
    groups = ["backlog", "unstarted", "started"]
    if include_closed:
        groups += ["completed", "cancelled"]
    ids = list(items.filter(state__group__in=groups).order_by("pk").values_list("id", flat=True))
    lead = project.project_lead
    now = timezone.now()
    assigned, affected, removed, history, added = set(), set(), [], [], []
    scope = dict(project=project, workspace_id=project.workspace_id, created_by_id=actor_id, updated_by_id=actor_id)

    def record(pk, person, adding):
        affected.add(pk)
        history.append(
            IssueActivity(
                **scope,
                issue_id=pk,
                actor_id=actor_id,
                field="assignees",
                verb="updated",
                epoch=now.timestamp(),
                comment="added assignee " if adding else "removed assignee ",
                old_value="" if adding else person.display_name,
                new_value=person.display_name if adding else "",
                old_identifier=None if adding else person.pk,
                new_identifier=person.pk if adding else None,
            )
        )

    links = (
        IssueAssignee.objects.select_for_update(of=("self",))
        .filter(project=project, issue_id__in=ids)
        .select_related("assignee")
    )
    for link in links:
        if link.assignee_id == lead.pk:
            assigned.add(link.issue_id)
        else:
            removed.append(link.pk)
            record(link.issue_id, link.assignee, False)
    for pk in ids:
        if pk not in assigned:
            added.append(IssueAssignee(**scope, issue_id=pk, assignee=lead))
            record(pk, lead, True)
    IssueAssignee.objects.filter(pk__in=removed).update(deleted_at=now, updated_at=now, updated_by_id=actor_id)
    IssueAssignee.objects.bulk_create(added, batch_size=200)
    IssueActivity.objects.bulk_create(history, batch_size=200)
    Issue.objects.filter(pk__in=affected).update(updated_by_id=actor_id, updated_at=now)
