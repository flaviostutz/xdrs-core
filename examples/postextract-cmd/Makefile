SHELL := /bin/bash

clean:
	@rm -rf .xdrs .agents node_modules .filedist.lock pnpm-lock.yaml AGENTS.md

install:
	pnpm add xdrs-core@file:../../dist/xdrs-core-0.0.1.tgz
	pnpm install

test: clean install
	# a scope that is in place when filedist runs gets added to the root index by the postExtractCmd
	mkdir -p .xdrs/acme
	printf -- '---\nname: acme\ndescription: Acme scope\nscope-type: standard\n---\n\n# acme\n' > .xdrs/acme/index.md
	pnpm exec filedist install
	test -e .xdrs/_core/adrs/principles/001-xdrs-standards.md
	# _core comes from the lock, so it is tagged read-only; the local acme scope is not (see _core-adr-policy-022.14)
	grep -q '^\[View scope _core\](_core/index.md) `read-only`$$' .xdrs/index.md
	grep -q '^\[View scope acme\](acme/index.md)$$' .xdrs/index.md
	@echo "All tests passed!"
