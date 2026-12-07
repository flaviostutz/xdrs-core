SHELL := /bin/bash

clean:
	@rm -rf output node_modules .filedist.lock .filedist.yml pnpm-lock.yaml AGENTS.md

test: clean install
	pnpm exec xdrs-core install --output ./output
	test -e output/AGENTS.md
	test ! -e output/README.md
	test ! -e output/LICENSE
	test -e .filedist.lock
	# .xdrs/index.md should not be tracked in .filedist.lock (it uses managed=false)
	! grep -e ".xdrs/index.md" .filedist.lock
	test -e output/.xdrs/_core/adrs/principles/001-xdrs-standards.md
	! grep -Eq "_local/(adrs|bdrs|edrs)/index\\.md" output/.xdrs/index.md

	# the published root index must be the template, not this project's own .xdrs/index.md
	diff ../../templates/root-index/index.md output/.xdrs/index.md
	! grep -q "agentme" output/.xdrs/index.md
	
	pnpm exec xdrs-core install --output ./output

	# test that .xdrs/index.md changes are preserved on re-extraction (--mutable)
	chmod +w output/.xdrs/index.md
	echo "## CUSTOM SECTION" >> output/.xdrs/index.md
	pnpm exec xdrs-core install --output ./output --mutable
	grep -q "CUSTOM SECTION" output/.xdrs/index.md

	# filedist check - verify managed files are in sync
	pnpm exec xdrs-core check --output ./output
	pnpm exec xdrs-core lint ./output

	mkdir -p output/.xdrs/_core/adrs/application
	cp output/.xdrs/_core/adrs/principles/001-xdrs-standards.md output/.xdrs/_core/adrs/application/001-duplicate-number.md
	! pnpm exec xdrs-core lint --all ./output

    # temper AGENTS.md and verify that it fails on check
	chmod +w output/AGENTS.md
	echo "## CUSTOM SECTION" >> output/AGENTS.md
	! pnpm exec xdrs-core check --output ./output

	# installing next to a new scope adds it to the root index (see _core-adr-policy-022.10)
	mkdir -p output/.xdrs/acme
	printf -- '---\nname: acme\ndescription: Acme scope\nscope-type: standard\n---\n\n# acme\n' > output/.xdrs/acme/index.md
	pnpm exec xdrs-core install --output ./output
	grep -q '^\[View scope acme\](acme/index.md)$$' output/.xdrs/index.md

	# --index=false leaves the root index untouched, the next sync drops the block of the scope that is gone
	rm -rf output/.xdrs/acme
	pnpm exec xdrs-core install --output ./output --index=false
	grep -q 'acme/index.md' output/.xdrs/index.md
	pnpm exec xdrs-core install --output ./output
	! grep -q 'acme/index.md' output/.xdrs/index.md

	# an index from an older xdrs-core release (with the placeholder section) is cleaned on the next sync
	printf '\n[OTHER SCOPES HERE]\n\n---\n' >> output/.xdrs/index.md
	grep -q 'OTHER SCOPES HERE' output/.xdrs/index.md
	pnpm exec xdrs-core install --output ./output
	! grep -q 'OTHER SCOPES HERE' output/.xdrs/index.md
	pnpm exec xdrs-core lint ./output
	@echo "All tests passed!"

install:
	# replace the dependency with the local package
	pnpm add xdrs-core@file:../../dist/xdrs-core-0.0.1.tgz
	pnpm install

