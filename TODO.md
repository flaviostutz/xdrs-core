# TODO
<!-- Format: see agentme-edr-001 -->

## 1- Remove skill bundling from the agentme scope and adopt skill dependency keys (2026-12-21)

- status: open
- prompt: `_core-adr-policy-021` (skill bundling) was removed from xdrs-core and replaced by `_core-adr-policy-025` (skill dependencies: `deps-skills`, `deps-scripts`, `deps-res`, `deps-bin` under SKILL.md `metadata`, plus a Pre-flight first step). agentme is an external, read-only scope (see `.filedist.lock`), so apply upstream, in the agentme repository: delete the per-skill `Makefile` and `bundle.mk` bundling files, remove the bundling rules from agentme-edr-005 (rule 08 and the 021 links), fix the dangling links to 021 (for example in the analyse-cvs SKILL.md), and optionally declare the new `deps-*` keys and a Pre-flight step in agentme skills.
- deferred reason: agentme is a read-only scope in this repository.
