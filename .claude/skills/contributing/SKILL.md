---
name: contributing
description: Standard contribution workflow for zwift-log-parser — issue, branch, verify, PR as chrisjwalk-bot. Use when making any code or docs change in this repo.
---

# Contribution workflow

## Branch and PR pattern (established convention)

1. Create a GitHub issue tracking the work: `gh issue create`
2. Branch from **`origin/main`** — never stale local main:
   `git fetch origin -q && git checkout -b <name> origin/main`
3. Make the change and verify locally (below)
4. Push and open the PR with `gh pr create` — internal automation is
   authored by **chrisjwalk-bot** (the maintainers' account); external
   contributors use their own accounts, forks welcome
5. Update the issue with the PR link; watch CI to green:
   `gh run watch <run-id> --exit-status`

## Local verification bar (CI enforces the same)

```bash
bun test                  # all tests pass
bun lint                  # zero warnings
bunx vitest run --coverage  # per-file thresholds enforced by vitest:
                            # lines/statements 80%, functions 60%, branches 70%
bun run build             # node bundle builds
```

New behavior needs tests — the per-file coverage thresholds fail otherwise.

## Repo conventions

- Bun workspace (`core/` + `cli/`); Bun for everything — no Nx, no pnpm
- Core is imported as `@zwift-log-parser/core`
- Test mocks: explicit factory functions with `vi.mock()` — Bun's runner has
  no auto-mocking
- **Regexes on uncontrolled log content are a CodeQL ReDoS finding** — prefer
  string scanning (`indexOf`/`slice`) over regex in parsers
- The CLI version is baked at build time via the `__ZLP_VERSION__` define —
  both `scripts/build.ts` and `scripts/compile.ts` set it
- Landing page lives in `docs/index.html`, deployed from `/docs` on main via
  GitHub Pages (self-contained HTML/CSS, no build system)
- **Conventional Commits** — release-please derives versions and changelogs
  from commit messages: `feat:` → minor, `fix:` → patch, `feat!:`/`BREAKING
CHANGE:` → major; `chore:`/`docs:`/`test:`/`style:` don't bump the version.
  **Reserve `feat:`/`fix:` for user-facing CLI changes** — infra, CI, tooling,
  and docs use `ci:`, `build:`, `chore:`, `docs:` so version numbers track the
  product, not the plumbing. End commit messages with the Claude Code
  attribution line.
- Commits are enforced locally: the Husky `commit-msg` hook runs commitlint
  (type enum: feat/fix/docs/style/refactor/test/chore/perf/ci/build, and a
  custom rule requires **every commit to reference its GitHub issue** — put
  `closes #NN` in the body) and the `pre-commit` hook runs prettier +
  eslint --fix via lint-staged. CI re-checks PR commit messages as a
  backstop.
- Releases are automated — see [[release]]
- Dependency bumps follow [[update-packages]]
