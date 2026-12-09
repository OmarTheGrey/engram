// SPDX-License-Identifier: AGPL-3.0-only
import { defineProject } from "vitest/config";
import { timeouts } from "../../vitest.shared.ts";

export default defineProject({ test: timeouts });
