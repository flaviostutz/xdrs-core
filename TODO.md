# TODO
<!-- Format: see agentme-edr-001 -->

## 2- Add Python (uv) support to skill bundling (2026-12-09)

- status: open
- prompt: Extend `_core-adr-policy-021` (skill bundling) so skills with Python scripts bundle and expand like TypeScript ones. Ship `pyproject.toml` and `uv.lock` unmodified, and make the bundle `Makefile` `install` target run a pinned frozen install (`uvx`/`uv sync --frozen --no-dev`) in `scripts/`, mechanical operations only (copy, sed, zip, pinned install). Add a Python fixture next to the TypeScript ones in `examples/skill-bundling/` with an unzip-outside-the-repo test. The agentme skill `analyse-cvs` (uv, `pyproject.toml`, `uv.lock`) is the real-world case, but agentme is read-only here, so change it upstream.
- deferred reason: First version covers TypeScript only, by decision.

## 1- Propose the new skill bundling rules upstream to the agentme scope (2026-12-09)

- status: open
- prompt: agentme is an external, read-only scope (see `.filedist.lock`), so apply upstream, in the agentme repository, what `_core-adr-policy-021` now requires. Per bundling skill: add the identical `bundle.mk`; copy it to `dist/<skill>/Makefile` in `build`; copy `package.json` and `pnpm-lock.yaml` when `"dependencies"` exists; reject duplicate dependency names; extend the `sed` link rewrite to every copied `.md`; exclude `node_modules` from the zip; make `test` unzip outside the repo and check links, black-box references and `make install` (see the worked example in 021 and `examples/skill-bundling/skills/fixture-parent/Makefile`). Fix undeclared sibling-skill links (get-web-contents, get-github-contents, get-azure-devops-contents, research-topic, resolve-pr-comments) by using plain names. Update agentme-edr-005 rule 08 (replace "copy production node_modules" with manifest, lockfile and `make install`; allow `make`) and cite 021 rule `14` from rules 01-03. A tested trial of all of this passed on the 10 skills before being reverted.
- deferred reason: agentme is a read-only scope in this repository.
