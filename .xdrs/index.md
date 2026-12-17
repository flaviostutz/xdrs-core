# XDRS Index

This index points to all type- and scope-specific XDRS (eXtensible Decision Record System) indexes. It covers Architectural (ADR), Business (BDR), and Engineering (EDR) contents. Each scope has its own canonical index that lists all Policies, Skills, Articles and Initiatives for that scope, organized by subject.

## Scope Indexes

XDRS scopes listed last override the ones listed first

Default ordering by scope type: `core → reference → platform → standard → _local`

Scopes tagged `disabled` MUST be ignored; `extends-only` scopes apply only via extends; `read-only` scopes MUST NOT be edited (see _core-adr-policy-022)

### _core

Defines how XDRS framework work
[View scope _core](_core/index.md)

---

### agentme

Curated library of XDRs and skills encoding best practices for AI coding agents across JavaScript, Go, and Python projects.
[View scope agentme](agentme/index.md) `read-only`

---

### _local (reserved)

_local scope is the default scope for new xdrs and might override other scope decisions. These decisions are local and are not supposed to be shared in other contexts.

Read _local scope index at `_local/index.md` when it exists.
