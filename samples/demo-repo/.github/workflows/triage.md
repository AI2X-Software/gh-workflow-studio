---
name: Issue Triage Agent
description: Automatically classify and label newly opened issues.
on:
  issues:
    types:
      - opened
  workflow_dispatch: {}
permissions:
  contents: read
  issues: read
engine: copilot
timeout-minutes: 10
tools:
  github:
    toolsets:
      - issues
      - labels
safe-outputs:
  add-labels:
    allowed:
      - bug
      - enhancement
      - question
      - needs-triage
  create-issue-comment:
    max: 1
---

# Issue Triage Instructions

Review the newly opened issue carefully:

1. Check whether the issue describes a bug, feature request, or question.
2. Apply one appropriate label from the allowed list.
3. If reproduction steps or environment details are missing, post a polite follow-up comment asking for them.
4. Keep comments concise and grounded in the repository's documentation.
