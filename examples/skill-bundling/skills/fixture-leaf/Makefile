SHELL := /bin/bash
MISE := mise exec --
TSX := npx -y tsx@4.23.15
NAME := fixture-leaf
BUILD := dist/$(NAME)

.PHONY: build test clean

build: clean
	mkdir -p $(BUILD)/scripts
	cp SKILL.md $(BUILD)/
	cp bundle.mk $(BUILD)/Makefile
	@if grep -q '"dependencies"' scripts/package.json; then cp scripts/package.json scripts/pnpm-lock.yaml $(BUILD)/scripts/; fi
	cd scripts && find src -name '*.ts' ! -name '*.test.ts' ! -name '*_mock.ts' -exec sh -c 'mkdir -p ../$(BUILD)/scripts/$$(dirname {}) && cp {} ../$(BUILD)/scripts/{}' \;
	cd $(BUILD) && zip -rq ../$(NAME).zip . -x '*/node_modules/*'

test: build
	@set -e; R=$$PWD; T=$$(mktemp -d); trap 'rm -rf "$$T"' EXIT; unzip -q dist/fixture-leaf.zip -d "$$T"; cd "$$T"; \
	for f in $$(find . -name '*.md' -not -path '*/node_modules/*'); do \
		grep -o ']([^)]*)' "$$f" | sed 's/^](//;s/)$$//;s/#.*//' | while read -r l; do \
			case "$$l" in ''|http*|mailto:*|'<'*) continue;; esac; \
			[ -e "$$(dirname "$$f")/$$l" ] && continue; \
			case "$$l" in [!.]*|./*|.assets/*|*/SKILL.md|*/skills/*) echo "unresolved link in $$f: $$l"; exit 1;; esac; \
			echo "not bundled (informational): $$f -> $$l"; \
		done; \
	done; \
	for s in $$(find . -name SKILL.md -not -path '*/node_modules/*'); do \
		if grep -rnE 'dist/[A-Za-z0-9._-]+/' "$$(dirname "$$s")" --exclude-dir=dist --exclude-dir=node_modules --exclude=Makefile | grep -vE 'dist/[A-Za-z0-9._-]+/SKILL\.md'; then \
			echo "black-box violation: only dist/<dep>/SKILL.md may reference a bundled dependency"; exit 1; \
		fi; \
	done; \
	if find . -path '*/.assets/shared/*' \( -name '*.sh' -o -name '*.js' -o -name '*.ts' -o -name '*.py' \) | grep -q .; then echo "executable content in shared assets"; exit 1; fi; \
	cd "$$R"; $(MISE) $(MAKE) -C "$$T" install; \
	cd "$$R"; out=$$($(MISE) bash -c 'cd "$$0" && $(TSX) scripts/src/hello.ts 60000' "$$T"); \
	[ "$$out" = "1m" ] || { echo "bundled leaf: expected 1m, got $$out"; exit 1; }

clean:
	rm -rf dist
