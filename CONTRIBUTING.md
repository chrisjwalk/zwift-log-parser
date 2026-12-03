# Contributing to Zwift Log Parser

Thanks for wanting to contribute! This is a Bun workspace monorepo — a TypeScript
CLI for parsing Zwift activity logs.

> Using Claude Code? The repo ships Claude Code skills under `.claude/skills/`
> (`contributing`, `release`, `update-packages`) — those load automatically and
> encode these same conventions.

## Getting started

```bash
bun install        # install dependencies
bun test           # run all tests
bun lint           # lint (zero warnings is the standard)
bun run dev        # run the CLI directly (no build needed)
bun run build      # bundle the CLI to dist/
```

## Workflow

1. **Open an issue** for anything non-trivial
2. Branch from a fresh `main` (`git fetch origin && git checkout -b <name> origin/main`)
3. Make your change — new behavior should come with tests
4. Verify locally (CI enforces the same):
   - `bun test` — all tests pass
   - `bun lint` — clean
   - `bunx vitest run --coverage` — per-file thresholds: lines/statements 80%, functions 60%, branches 70%
   - `bun run build` — the bundle builds
5. Open a pull request from your own account — forks welcome. (PRs authored by
   `chrisjwalk-bot` are the maintainers' own automation, not a contributor
   requirement.)

## Conventions

- **Bun for everything** — installs, tests, scripts. No Nx, no pnpm.
- Core is imported as `@zwift-log-parser/core`
- Tests: explicit factory functions with `vi.mock()` — Bun's runner does not
  auto-mock without a factory
- **Regexes on uncontrolled log content are CodeQL ReDoS findings** — prefer
  string scanning (`indexOf`/`slice`) over regex when parsing log files
- The CLI version is baked at build time via `__ZLP_VERSION__` — both
  `scripts/build.ts` and `scripts/compile.ts` define it
- The landing page (`docs/index.html`) is a self-contained static site deployed
  from `/docs` on main via GitHub Pages

## Commit conventions

Release automation (release-please) derives versions and changelogs from
**Conventional Commits**:

- `feat: …` → minor version bump
- `fix: …` → patch version bump
- `feat!: …` or a `BREAKING CHANGE:` footer → major version bump
- `chore:`, `docs:`, `test:`, `style:`, `refactor:`, `ci:`, `build:` → no version bump

**Reserve `feat:`/`fix:` for user-facing CLI changes** — infrastructure, CI,
tooling, and docs use `ci:`/`build:`/`chore:`/`docs:` so version numbers track
the product rather than the plumbing.

These conventions are enforced: a Husky `commit-msg` hook runs commitlint on
every commit (including a custom rule that **every commit must reference its
GitHub issue** — put `closes #NN` in the commit body), a `pre-commit` hook runs
prettier + eslint --fix on staged files via lint-staged, and CI re-checks PR
commit messages.

## Releasing

Automated: release-please opens a release PR (version + changelog) after each
push to main — merge it and the tag + GitHub Release are created; the build
workflow ships npm (staged, maintainer-approved) and standalone binaries.
See `.claude/skills/release/SKILL.md`.

## Dependency updates

See `.claude/skills/update-packages/SKILL.md`. Short version: minor/patch only
by default, `bun outdated` to discover, fix `bun audit` findings via `overrides`
floors in the root `package.json`.
