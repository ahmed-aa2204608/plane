# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

import uuid
from django.db import models
from django.db.models.functions import Lower


class Column(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE)
    name = models.CharField(max_length=48)
    kind = models.CharField(max_length=12)
    options = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]
        constraints = [models.UniqueConstraint(Lower("name"), "workspace", name="portfolio_column_name")]


class Cell(models.Model):
    project = models.ForeignKey("db.Project", on_delete=models.CASCADE)
    column = models.ForeignKey(Column, on_delete=models.CASCADE)
    value = models.JSONField()

    class Meta:
        constraints = [models.UniqueConstraint(fields=["project", "column"], name="portfolio_unique_cell")]
