---
name: release
description: Release zwift-log-parser — release-please computes the version from Conventional Commits, maintainers merge one PR, approve the staged npm publish. Use when asked to release, publish, or ship a new version.
---

# Releasing zwift-log-parser

Versioning is automated by **release-please**: Conventional Commits decide the
next version, `CHANGELOG.md` is generated, and maintainers just merge one PR.

## The flow

1. **Commit conventionally** — `feat:` → minor, `fix:` → patch, `feat!:` or
   `BREAKING CHANGE:` → major. `chore:`/`docs:`/`test:`/`style:` don't bump the
   version (see [[contributing]]).
2. **release-please** (runs on every push to main) opens/updates a release PR
   with the version bump + changelog — review and merge it.
3. Merging the release PR creates the tag + GitHub Release, and the **release
   job in the same workflow** (gated on release-please's `release_created`
   output — cross-workflow events don't fire from GITHUB_TOKEN actions) builds
   the tagged commit, packs the tarball, **compiles the 5 standalone
   binaries**, stages the npm publish, and uploads assets to the Release.
4. **Approve the staged version** on npmjs.com (or `npm stage approve <id>`,
   2FA required) — the npm version goes live only after approval. GitHub
   Release assets are available immediately.

## Tags

release-please creates tags in its default format: `zwift-log-parser-vX.Y.Z`
(the bare `v0.3.0` tag predates release-please). The release job's version
check strips either prefix.

## Manual re-ship (recovery)

If a release job fails after the Release exists, re-run the build for that tag:
**Actions → Release → Run workflow** with the tag input (e.g.
`zwift-log-parser-v0.4.0`). It re-stages npm and re-uploads assets without
touching release-please.

## Gotchas learned the hard way

- npm version numbers are **one-shot** — never re-bump to a used version.
- The trusted publisher on npm is configured for `release.yml` with
  **"Allow publish?" unchecked** (staged publishing); it expires if unused
  for ~2 days — validate by publishing.
- Publishing is staged: `npm stage publish` + maintainer approval; provenance
  is attached automatically for OIDC publishes.
- Never reference the `secrets` context in a step-level `if:` — GitHub
  rejects the entire workflow file ("Unrecognized named-value: 'secrets'").
- Unpublishing a version locks the package name from republishing for 24h.
- The npm CDN caches packuments for minutes — check truth with
  `npm view <pkg> dist-tags --prefer-online`.
- Bootstrap: 0.3.0 shipped via the legacy manual flow; release-please took
  over at 0.4.0 (the first two automated releases needed a dispatch re-ship
  after the GITHUB_TOKEN event-trigger gap was fixed in #57).
