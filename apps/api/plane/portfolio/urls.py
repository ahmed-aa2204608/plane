# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.urls import path

from .views import Portfolio

urlpatterns = [path("portfolio/<slug:slug>/", Portfolio.as_view(), name="workspace-portfolio")]
