---
name: mydevkit-adr-policy-001-publish-mydevkit-as-an-extension-package
description: Defines how mydevkit publishes as a XDRS extension package composing xdrs-core. Use as an example of reusable XDRS package composition.
valid-from: 2025-01-01
apply-to: extension packages
---

# mydevkit-adr-policy-001: Publish mydevkit as an extension package

## Context and Problem Statement

We want a small but working example of a reusable XDRS package that extends `xdrs-core` without
embedding its `filedist` configuration in `package.json`.

Question: How should this example package compose `xdrs-core` and its own scope for consumers?

## Decision Outcome

**Use a standalone `.filedist-package.yml` package config**

The package uses `.filedist-package.yml` as the source of truth for extraction rules and composes the
published `xdrs-core` package with the local `mydevkit` scope.

### Details

- The package MUST keep its extraction rules in `.filedist-package.yml`.
- The package MUST expose a thin `bin/mydevkit.js` wrapper so consumers run `install` and `check`
  through the package name.
- The package MUST keep authored records under `.xdrs/mydevkit/**`.
- The package MUST NOT ship a root `.xdrs/index.md`; its wrapper MUST call `registerIndexSync` from
  `xdrs-core` so `_core` and `mydevkit` are listed in the consumer's root index after install.
- The package MUST declare `xdrs-core` as a peer dependency.
- Consumer projects SHOULD install both `mydevkit` and `xdrs-core` when they also want the
  `xdrs-core lint` command available directly.

## References

- [release-package](skills/release-package/SKILL.md) - Skill for packing, verifying, and publishing the example package