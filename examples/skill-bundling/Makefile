SHELL := /bin/bash
MISE := mise exec --
# negative cases run on a throwaway copy of skills/ (gitignored .tmp/, still inside the repo so mise resolves)
NEG := $(CURDIR)/.tmp/neg

.PHONY: build lint test test-negative clean

build:
	$(MAKE) -C skills/fixture-parent build

# the worked example in _core-adr-policy-021 must equal the tested fixture files
lint:
	node check-policy-example.js

# positive: build, unzip outside the repo, install, run the leaf script from the expanded parent bundle
test: test-negative
	$(MAKE) -C skills/fixture-leaf test
	$(MAKE) -C skills/fixture-parent test

# negative: each broken bundle must make `make test` fail with the expected message
test-negative:
	@set -e; N=$(NEG); export N; trap 'rm -rf "$$N"' EXIT; \
	expect_fail() { \
		msg="$$1"; shift; rm -rf "$$N"; mkdir -p "$$N"; cp -R skills "$$N/skills"; "$$@"; \
		if out=$$($(MAKE) -C "$$N/skills/fixture-parent" test 2>&1); then echo "expected failure: $$msg"; exit 1; fi; \
		echo "$$out" | grep -q "$$msg" || { echo "missing message '$$msg' in:"; echo "$$out" | tail -5; exit 1; }; \
		echo "negative case ok: $$msg"; \
	}; \
	expect_fail "unresolved link" sh -c 'echo "[x](../missing-skill/SKILL.md)" >> "$$N/skills/fixture-parent/SKILL.md"'; \
	expect_fail "black-box violation" sh -c 'echo "see dist/fixture-leaf/scripts/src/hello.ts" >> "$$N/skills/fixture-parent/references/detail.md"'; \
	expect_fail "ERR_PNPM_OUTDATED_LOCKFILE" sh -c 'sed -i.bak "s/\"ms\": \"2.1.3\"/\"ms\": \"2.1.2\"/" "$$N/skills/fixture-leaf/scripts/package.json"'; \
	expect_fail "executable content in shared assets" sh -c 'echo "console.log(1)" > "$$N/skills/.assets/evil.ts"; echo "[y](../.assets/evil.ts)" >> "$$N/skills/fixture-parent/SKILL.md"; sed -i.bak "s#^SHARED := .*#SHARED := ../.assets/shared-note.md ../.assets/evil.ts#" "$$N/skills/fixture-parent/Makefile"'

clean:
	$(MAKE) -C skills/fixture-leaf clean
	$(MAKE) -C skills/fixture-parent clean
