# Bundle Makefile (_core-adr-policy-021): copied unmodified to the root of an expanded bundle.
# `make install` installs the production dependencies of this skill and of every bundled dependency.
SHELL := /bin/bash

.PHONY: install

install:
	@if [ -f "$(CURDIR)/scripts/package.json" ]; then \
		v=$$(sed -n 's/.*"packageManager"[^"]*"pnpm@\([0-9][^"+]*\).*/\1/p' "$(CURDIR)/scripts/package.json"); \
		[ -n "$$v" ] || { echo "scripts/package.json needs \"packageManager\": \"pnpm@<version>\""; exit 1; }; \
		echo ">>> $(CURDIR): installing production dependencies with pnpm@$$v"; \
		(cd "$(CURDIR)/scripts" && npx -y pnpm@$$v install --prod --frozen-lockfile --ignore-scripts) || exit 1; \
	fi
	@for d in "$(CURDIR)"/dist/*/; do \
		if [ -f "$$d/Makefile" ]; then $(MAKE) -C "$$d" install || exit 1; fi; \
	done
