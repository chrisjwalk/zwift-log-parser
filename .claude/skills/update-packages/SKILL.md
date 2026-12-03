---
name: update-packages
description: Update all npm packages in this Bun workspace to their latest versions, fix audit findings via overrides, and close covered dependabot PRs. Use when asked to update, upgrade, or consolidate dependencies.
---

# Update Packages Workflow (Bun workspace)

This repo is a Bun workspace — there is no pnpm, no Nx, and no
`tools/update-packages` script. Use Bun tooling throughout.

## 1. Track and branch

```bash
gh issue create --title "chore: update all packages to latest" --body "..."
git fetch origin -q && git checkout -b update-packages-<issue> origin/main
```

(Full flow conventions: [[contributing]].)

## 2. Find outdated packages

```bash
bun outdated
```

## 3. Bump

- Take minor/patch bumps within the current major — edit the version ranges in
  `package.json` (root + `core/`) and run `bun install`
- **Skip major bumps by default** — historically deferred here: `chalk`,
  `ink`, `typescript`, `@types/node`, `vitest`. Confirm with the user before
  taking any major.

## 4. Fix audit findings

```bash
bun audit
```

For each remaining vulnerable transitive package:

1. `bun pm why <pkg>` (or check the audit output) to find the chain
2. Raise the floor of the matching `overrides` entry in the **root**
   `package.json` (overrides live there, not in workspace packages), e.g.
   `"ws": ">=8.20.1 <9"` — the upper bound forces re-resolution when the floor
   alone doesn't move the lockfile
3. If no patched version exists yet, leave the finding and note it in the PR
4. `bun install` and re-run `bun audit` until clean

## 5. Verify (CI enforces the same)

```bash
bun test
bun lint
bunx vitest run --coverage
bun run build
```

## 6. PR and cleanup

- Push and open the PR (maintainer automation uses the `chrisjwalk-bot`
  account; external contributors use their own); update the issue
- Close covered dependabot PRs:
  `gh pr close <n> --comment "Covered by consolidated update PR" --delete-branch`
- Leave open dependabot PRs for intentionally-omitted majors or unfixable
  findings; dependabot may recreate PRs after merge — re-close if already
  updated
