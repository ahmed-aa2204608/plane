# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from datetime import date
from decimal import Decimal, InvalidOperation
from uuid import UUID

from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from plane.app.views.base import BaseAPIView
from plane.db.models import Issue, IssueAssignee, Project, ProjectMember, State, WorkspaceMember, Workspace
from .models import Cell, Column


def uid(value):
    try:
        return UUID(str(value))
    except ValueError:
        raise ValidationError("Invalid record ID.")


def clean_value(column, value):
    if value is None or value == "":
        return None
    if not isinstance(value, str) or len(value) > 500:
        raise ValidationError("Enter up to 500 characters.")
    if column.kind == "choice" and value not in column.options:
        raise ValidationError("Choose a listed option.")
    if column.kind == "date":
        try:
            return date.fromisoformat(value).isoformat()
        except ValueError:
            raise ValidationError("Enter a date.")
    if column.kind in ("number", "percent", "currency"):
        try:
            n = Decimal(value)
            if not n.is_finite() or abs(n) >= 10**14 or n.as_tuple().exponent < -4:
                raise ValueError
            return format(n, "f")
        except (InvalidOperation, ValueError, ArithmeticError):
            raise ValidationError("Use a number below 100 trillion with up to four decimal places.")
    return value.strip() or None


def scope(user, slug):
    wm = get_object_or_404(
        WorkspaceMember.objects.select_related("workspace"),
        member=user,
        workspace__slug=slug,
        workspace__deleted_at__isnull=True,
        is_active=True,
        role__gte=15,
    )
    roles = dict(
        ProjectMember.objects.filter(
            workspace=wm.workspace,
            member=user,
            is_active=True,
            role__gte=15,
            project__archived_at__isnull=True,
            project__deleted_at__isnull=True,
        ).values_list("project_id", "role")
    )
    return wm.workspace, wm.role == 20, roles


def members(workspace, project_ids):
    eligible = WorkspaceMember.objects.filter(workspace=workspace, is_active=True, role__gte=15).values("member_id")
    return (
        ProjectMember.objects.filter(
            workspace=workspace,
            project_id__in=project_ids,
            member_id__in=eligible,
            is_active=True,
            role__gte=15,
            member__is_bot=False,
            member__is_active=True,
        )
        .select_related("member")
        .order_by("member__display_name")
    )


class Portfolio(BaseAPIView):
    def get(self, request, slug):
        workspace, admin, roles = scope(request.user, slug)
        projects = {
            p.pk: dict(
                id=p.pk,
                title=p.name,
                key=p.identifier,
                owner=p.project_lead_id,
                canManage=admin or roles[p.pk] == 20,
                people=[],
                states=[],
                cells={},
            )
            for p in Project.objects.filter(workspace=workspace, id__in=roles).order_by("name")
        }
        for pm in members(workspace, projects):
            projects[pm.project_id]["people"].append(dict(id=pm.member_id, name=pm.member.display_name))
        for state in State.objects.filter(project_id__in=projects, workspace=workspace).order_by("sequence"):
            if state.group != "triage":
                projects[state.project_id]["states"].append(dict(id=state.id, name=state.name, group=state.group))
        columns = Column.objects.filter(workspace=workspace).values("id", "name", "kind", "options")
        for cell in Cell.objects.filter(column__workspace=workspace, project_id__in=projects):
            projects[cell.project_id]["cells"][str(cell.column_id)] = cell.value
        issues = (
            Issue.issue_objects.filter(
                workspace=workspace,
                project_id__in=projects,
                deleted_at__isnull=True,
                state__group__in=["backlog", "unstarted", "started", "completed", "cancelled"],
            )
            .select_related("state")
            .order_by("target_date", "sequence_id")
        )
        items = {
            i.pk: dict(
                id=i.pk,
                project=i.project_id,
                title=i.name,
                number=i.sequence_id,
                state=i.state_id,
                group=i.state.group,
                priority=i.priority,
                due=i.target_date,
                people=[],
            )
            for i in issues
        }
        for link in IssueAssignee.objects.filter(
            workspace=workspace, project_id__in=projects, issue_id__in=items
        ).select_related("assignee"):
            items[link.issue_id]["people"].append(dict(id=link.assignee_id, name=link.assignee.display_name))
        return Response(
            dict(
                name=workspace.name,
                admin=admin,
                columns=list(columns),
                projects=list(projects.values()),
                items=list(items.values()),
            ),
            headers={"Cache-Control": "private, no-store"},
        )

    @transaction.atomic
    def post(self, request, slug):
        workspace, admin, roles = scope(request.user, slug)
        data = request.data
        if not isinstance(data, dict):
            raise ValidationError("Expected a JSON object.")
        action = data.get("action")
        if action in ("add", "rename", "remove"):
            if not admin:
                raise PermissionDenied()
            Workspace.objects.select_for_update().get(pk=workspace.pk)
            columns = Column.objects.filter(workspace=workspace)
            col = (
                Column(workspace=workspace)
                if action == "add"
                else get_object_or_404(columns.select_for_update(), pk=uid(data.get("column")))
            )
            if action == "remove":
                col.delete()
                return Response({"ok": True})
            name = data.get("name")
            if not isinstance(name, str) or not 1 <= len(name.strip()) <= 48:
                raise ValidationError("Give the column a name of up to 48 characters.")
            name = name.strip()
            if (
                name.lower() in ("owner", "project", "progress", "pending")
                or columns.exclude(pk=col.pk).filter(name__iexact=name).exists()
            ):
                raise ValidationError("That column already exists.")
            col.name = name
            if action == "add":
                col.kind = data.get("kind")
                if col.kind not in ("choice", "text", "number", "percent", "currency", "date"):
                    raise ValidationError("Choose a supported type.")
                if col.kind == "choice":
                    choices = data.get("options")
                    if (
                        not isinstance(choices, list)
                        or not 1 <= len(choices) <= 40
                        or not all(isinstance(x, str) and 0 < len(x.strip()) <= 50 for x in choices)
                    ):
                        raise ValidationError("Provide 1 to 40 choices of up to 50 characters each.")
                    col.options = list(dict.fromkeys(x.strip() for x in choices))
            col.save()
            return Response({"id": col.pk})
        project = get_object_or_404(
            Project.objects.select_for_update(),
            workspace=workspace,
            id=uid(data.get("project")),
            pk__in=roles,
            archived_at__isnull=True,
        )
        if not (admin or roles[project.pk] == 20):
            raise PermissionDenied()
        if action == "owner":
            previous = str(project.project_lead_id or "")
            if previous != data.get("previous"):
                return Response({"detail": "The lead changed. Refresh before reassigning."}, status=409)
            person = get_object_or_404(members(workspace, [project.pk]), member_id=uid(data.get("owner")))
            if person.member_id != project.project_lead_id:
                project.project_lead = person.member
                project.save(
                    portfolio_actor=request.user.pk,
                    portfolio_include_closed=data.get("closed") is True,
                    update_fields=["project_lead", "updated_at", "updated_by"],
                )
            return Response({"ok": True})
        if action == "cell":
            col = get_object_or_404(Column.objects.select_for_update(), pk=uid(data.get("column")), workspace=workspace)
            val = clean_value(col, data.get("value"))
            rows = Cell.objects.filter(project=project, column=col)
            if rows.values_list("value", flat=True).first() != data.get("previous"):
                return Response({"detail": "This value changed. Refresh and try again."}, status=409)
            if val is None:
                rows.delete()
            else:
                Cell.objects.update_or_create(project=project, column=col, defaults={"value": val})
            return Response({"value": val})
        raise ValidationError("Unknown action.")
