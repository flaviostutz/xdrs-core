SHELL := /bin/bash
MISE := mise exec --
TSX := npx -y tsx@4.23.15
NAME := fixture-parent
BUILD := dist/$(NAME)

DEPS := ../fixture-leaf
SHARED := ../.assets/shared-note.md

.PHONY: build test clean

build: clean
	mkdir -p $(BUILD)/scripts
	cp SKILL.md $(BUILD)/
	cp bundle.mk $(BUILD)/Makefile
	cp -R references $(BUILD)/references
	@for s in $(SHARED); do \
		mkdir -p $(BUILD)/.assets/shared; cp $$s $(BUILD)/.assets/shared/; \
		find $(BUILD) -name '*.md' -not -path '$(BUILD)/dist/*' -exec sed -i.bak "s#$$s#.assets/shared/$$(basename $$s)#g" {} + && find $(BUILD) -name '*.bak' -delete; \
	done
	@for d in $(DEPS); do \
		name=$$(basename $$d); \
		[ ! -e $(BUILD)/dist/$$name ] || { echo "duplicate bundled dependency name $$name"; exit 1; }; \
		mkdir -p $(BUILD)/dist/$$name; \
		if [ -f $$d/Makefile ]; then \
			$(MAKE) -C $$d build; \
			cp -R $$d/dist/$$name/. $(BUILD)/dist/$$name/; \
		else \
			cp $$d/SKILL.md $(BUILD)/dist/$$name/; \
		fi; \
		find $(BUILD) -name '*.md' -not -path '$(BUILD)/dist/*' -exec sed -i.bak "s#$$d/SKILL.md#dist/$$name/SKILL.md#g" {} + && find $(BUILD) -name '*.bak' -delete; \
	done
	cd $(BUILD) && zip -rq ../$(NAME).zip . -x '*/node_modules/*'

test: build
	@set -e; R=$$PWD; T=$$(mktemp -d); trap 'rm -rf "$$T"' EXIT; unzip -q dist/fixture-parent.zip -d "$$T"; cd "$$T"; \
	for name in $(notdir $(DEPS)); do \
		grep -q "dist/$$name/SKILL.md" SKILL.md || { echo "bundled link for $$name missing"; exit 1; }; \
		[ -f dist/$$name/SKILL.md ] || { echo "bundled $$name missing"; exit 1; }; \
	done; \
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
	cd "$$R"; out=$$($(MISE) bash -c 'cd "$$0/dist/fixture-leaf" && $(TSX) scripts/src/hello.ts 120000' "$$T"); \
	[ "$$out" = "2m" ] || { echo "bundled dependency: expected 2m, got $$out"; exit 1; }; \
	test -f "$$T/.assets/shared/shared-note.md"

clean:
	rm -rf dist
