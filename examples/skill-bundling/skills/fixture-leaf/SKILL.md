---
name: fixture-leaf
description: Fixture skill for the bundling example. Formats a millisecond duration through its pinned ms dependency. Use only in examples/skill-bundling tests.
metadata:
  author: xdrs-core
  version: "1.0.0"
  updated: 2026-12-09
---

# fixture-leaf

## Instructions

### Runtime Requirements

- Node 24 or newer, `npx` and `make`.
- Preflight: when `scripts/node_modules` is missing, ask the user once, then run `make install` in the folder that holds this file. When `make` is missing, halt and print `cd scripts && npx -y pnpm@10.14.0 install --prod --frozen-lockfile --ignore-scripts`.

### Steps

1. Run `npx -y tsx@4.23.15 scripts/src/hello.ts <milliseconds>` and return the printed text (<10 words).
