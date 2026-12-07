# mydevkit

This example shows a reusable xdrs-core extension package that keeps its `filedist` configuration
in [.filedist-package.yml](.filedist-package.yml) instead of embedding it in `package.json`.

The package composes two sources into one installable CLI:

- the published `xdrs-core` package for `_core`, `AGENTS.md`, the root index template, and the base extraction flow
- the local `.xdrs/mydevkit/**` scope shipped by this package; the package ships no root index, the `mydevkit` scope is added to the consumer's `.xdrs/index.md` after install (skip with `--index=false`)
- the [consumer](consumer) workspace, which contains the local integration test flow for the packed tarball
- a sample PNG in `.xdrs/mydevkit/adrs/principles/articles/.assets/` showing how document-local binary assets ship with the example package

## Files to look at

- [.filedist-package.yml](.filedist-package.yml) - package extraction rules and `xdrs-core` composition
- [package.json](package.json) - published package metadata and dependencies
- [bin/mydevkit.js](bin/mydevkit.js) - thin CLI wrapper for `filedist` that also syncs the consumer's root index through `registerIndexSync` from `xdrs-core`
- [consumer/Makefile](consumer/Makefile) - local consumer install, extract, lint, and verification flow
- [.xdrs/mydevkit/adrs/index.md](.xdrs/mydevkit/adrs/index.md) - canonical index for the custom scope

## Use this package in your own project

When this package is published to npm, a consumer project can use it like this:

```bash
pnpm add -D xdrs-core mydevkit
pnpm exec mydevkit install
pnpm exec mydevkit check
pnpm exec xdrs-core lint .
```

If you want to inspect the local tarball flow from this repository, run:

```bash
make -C examples/mydevkit test
```

That target packs this example and then delegates to the [consumer](consumer) Makefile, which
installs the local tarball, extracts the composed XDRS tree, verifies the generated skill symlink,
and lints the resulting workspace.

For a fuller production-oriented package built on top of xdrs-core, see
[flaviostutz/agentme](https://github.com/flaviostutz/agentme).