all: build test lint


build: install
	pnpm pack --pack-destination=./dist
	make -C examples/mydevkit build

lint: build
	node ./lib/lint.js .
	make -C examples/mydevkit lint
	node ./lib/lint.js examples/mydevkit/consumer/output
	make -C examples/load-test lint

test: build
	make test-lib
	make -C examples/basic-usage test
	make -C examples/postextract-cmd test
	make -C examples/mydevkit test
	make -C examples/typed-scope test

test-lib:
	pnpm exec jest --runInBand --testRegex=".*/lib/.*\.test\.js$$" --testPathIgnorePatterns="node_modules" --verbose

test-integration:
	pnpm exec jest --runInBand --testRegex=".*/skills/.*\.test\.int\.js$$" --testPathIgnorePatterns="node_modules|/output/" --verbose

clean:
	rm -rf dist node_modules tmp city-traffic
	make -C examples/basic-usage clean
	make -C examples/postextract-cmd clean
	make -C examples/mydevkit clean

install:
# 	pnpm add filedist@file:../filedist/lib/dist/filedist-0.0.1.tgz
	pnpm install

publish:
	npx -y monotag@1.26.0 current --bump-action=latest --prefix=
	@VERSION=$$(node -p "require('./package.json').version"); \
	if echo "$$VERSION" | grep -q '-'; then \
		TAG=$$(echo "$$VERSION" | sed 's/[0-9]*\.[0-9]*\.[0-9]*-\([a-zA-Z][a-zA-Z0-9]*\).*/\1/'); \
		echo "Prerelease version $$VERSION detected, publishing with --tag $$TAG to avoid it being 'latest'"; \
		npm publish --no-git-checks --tag "$$TAG"; \
	else \
		npm publish --no-git-checks; \
	fi

bump:
	# update filedist dependencies
	pnpm add filedist@latest
	pnpm install

	# update agentme files
	pnpm dlx filedist@latest update
