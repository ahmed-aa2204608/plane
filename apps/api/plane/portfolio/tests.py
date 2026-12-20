# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.test import TestCase
from django.urls import reverse
from rest_framework.test import APIRequestFactory, force_authenticate

from plane.db.models import (
    DEFAULT_STATES,
    Issue,
    IssueAssignee,
    Project,
    ProjectMember,
    State,
    User,
    Workspace,
    WorkspaceMember,
)
from .models import Cell
from .views import Portfolio


class PortfolioTests(TestCase):
    def setUp(self):
        self.admin, self.member = [
            User.objects.create(username=name, email=f"{name}@example.test", display_name=name)
            for name in ("owner", "member")
        ]
        self.workspace = Workspace.objects.create(name="Portfolio tests", slug="portfolio-tests", owner=self.admin)
        self.scope = dict(workspace=self.workspace, created_by=self.admin, updated_by=self.admin)
        self.project, self.other = [
            Project.objects.create(identifier=key, name=key, project_lead=self.admin, **self.scope)
            for key in ("ONE", "TWO")
        ]
        for user, role in ((self.admin, 20), (self.member, 15)):
            WorkspaceMember.objects.create(member=user, role=role, **self.scope)
            ProjectMember.objects.create(project=self.project, member=user, role=role, **self.scope)
        ProjectMember.objects.create(project=self.other, member=self.admin, role=20, **self.scope)
        self.tasks = {}
        for values in DEFAULT_STATES:
            state = State.objects.create(project=self.project, **values, **self.scope)
            task = Issue.objects.create(project=self.project, state=state, name=state.name, **self.scope)
            self.tasks[state.group] = task
            if state.group != "backlog":
                IssueAssignee.objects.create(project=self.project, issue=task, assignee=self.admin, **self.scope)
        state = State.objects.create(project=self.other, **DEFAULT_STATES[0], **self.scope)
        self.unrelated = Issue.objects.create(project=self.other, state=state, name="Other project", **self.scope)

    def call(self, user=None, **body):
        path = reverse("workspace-portfolio", kwargs={"slug": self.workspace.slug})
        factory = APIRequestFactory()
        request = factory.post(path, body, format="json") if body else factory.get(path)
        force_authenticate(request, user=user or self.admin)
        return Portfolio.as_view()(request, slug=self.workspace.slug)

    def assignees(self, task):
        return set(IssueAssignee.objects.filter(issue=task).values_list("assignee_id", flat=True))

    def test_owner_change_only_affects_open_work_in_this_project(self):
        IssueAssignee.objects.create(
            project=self.project, issue=self.tasks["started"], assignee=self.member, **self.scope
        )
        change = dict(action="owner", project=self.project.pk, previous=str(self.admin.pk), owner=self.member.pk)
        self.assertEqual(self.call(**change).status_code, 200)
        self.assertEqual(self.call(**change).status_code, 409)
        self.project.refresh_from_db()
        self.assertEqual(self.project.default_assignee_id, self.member.pk)
        for group, task in self.tasks.items():
            expected = self.member if group in ("started", "unstarted", "backlog") else self.admin
            self.assertEqual(self.assignees(task), {expected.pk})
        self.assertFalse(self.assignees(self.unrelated))
        self.project.project_lead = self.admin
        self.project.save(update_fields=["project_lead"])
        self.assertEqual(self.assignees(self.tasks["started"]), {self.admin.pk})

    def test_board_obeys_project_membership(self):
        self.assertEqual(len(self.call().data["projects"]), 2)
        data = self.call(user=self.member).data
        self.assertEqual({row["project"] for row in data["items"]}, {self.project.pk})
        self.assertEqual(
            {item["id"] for item in data["items"]}, {task.pk for group, task in self.tasks.items() if group != "triage"}
        )
        self.assertFalse(data["projects"][0]["canManage"])

    def test_column_validation_permissions_and_conflict(self):
        add = dict(action="add", name="Impact", kind="choice", options=["High", "Low"])
        self.assertEqual(self.call(user=self.member, **add).status_code, 403)
        column = self.call(**add).data["id"]
        edit = dict(action="cell", project=self.project.pk, column=column)
        self.assertEqual(self.call(value="Invalid", **edit).status_code, 400)
        self.assertEqual(self.call(value="High", **edit).status_code, 200)
        self.assertEqual(self.call(value="Low", **edit).status_code, 409)
        self.assertEqual(Cell.objects.get(column_id=column).value, "High")
        self.assertEqual(self.call(action="remove", column=column).status_code, 200)
        self.assertFalse(Cell.objects.filter(column_id=column).exists())
