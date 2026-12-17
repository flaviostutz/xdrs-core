SHELL := /bin/bash

clean:
	@rm -rf node_modules .filedist.lock .xdrs/_core AGENTS.md pnpm-lock.yaml output

install:
	pnpm install

lint: clean install
	cp .xdrs/index.md .index.before.md
	pnpm exec xdrs-core install
	# the root index already lists every scope, so the sync must leave it untouched
	diff .index.before.md .xdrs/index.md
	@rm .index.before.md
	pnpm exec xdrs-core lint .

test: lint test-index-sync

# starts from the generic root index and lets the sync add every scope (see _core-adr-policy-022.10-12)
test-index-sync:
	rm -rf output && mkdir output && cp -R .xdrs output/.xdrs
	cp ../../templates/root-index/index.md output/.xdrs/index.md
	pnpm exec xdrs-core index ./output
	# ordered by scope type: core, reference, platform, then standard and custom types; _local is never listed
	test "$$(grep -o '^\[View scope [^]]*\]' output/.xdrs/index.md | tr '\n' ' ')" = "[View scope _core] [View scope ecomm-core] [View scope ecomm-ref-payments] [View scope ecomm-plat-cloud] [View scope checkout] "
	grep -q '^\[View scope ecomm-ref-payments\](ecomm-ref-payments/index.md) `extends-only`$$' output/.xdrs/index.md
	grep -q '^### checkout$$' output/.xdrs/index.md
	! grep -q 'View scope _local' output/.xdrs/index.md
	pnpm exec xdrs-core lint ./output
	# a second run changes nothing
	cp output/.xdrs/index.md output/index.before.md
	pnpm exec xdrs-core index ./output
	diff output/index.before.md output/.xdrs/index.md
	# read-only globs tag matching scopes, keep their other tags and are idempotent (see _core-adr-policy-022.14)
	pnpm exec xdrs-core index ./output --read-only="ecomm-ref-*,checkout"
	grep -q '^\[View scope ecomm-ref-payments\](ecomm-ref-payments/index.md) `extends-only` `read-only`$$' output/.xdrs/index.md
	grep -q '^\[View scope checkout\](checkout/index.md) `read-only`$$' output/.xdrs/index.md
	pnpm exec xdrs-core lint ./output
	cp output/.xdrs/index.md output/index.before.md
	pnpm exec xdrs-core index ./output --read-only="ecomm-ref-*,checkout"
	diff output/index.before.md output/.xdrs/index.md
	# cleanup: legacy placeholder, a block of a scope that is gone and a duplicated separator
	printf '\n### gone-scope\n\nNot installed anymore.\n\n[View scope gone-scope](gone-scope/index.md)\n\n---\n\n[OTHER SCOPES HERE]\n\n---\n\n---\n' >> output/.xdrs/index.md
	pnpm exec xdrs-core index ./output
	! grep -q 'gone-scope\|OTHER SCOPES HERE' output/.xdrs/index.md
	# removing a scope folder drops its block, and --cleanup-orphans=false keeps it
	rm -rf output/.xdrs/ecomm-plat-cloud
	pnpm exec xdrs-core index ./output --cleanup-orphans=false
	grep -q 'View scope ecomm-plat-cloud' output/.xdrs/index.md
	pnpm exec xdrs-core index ./output
	! grep -q 'ecomm-plat-cloud' output/.xdrs/index.md
	pnpm exec xdrs-core lint ./output
	rm -rf output
