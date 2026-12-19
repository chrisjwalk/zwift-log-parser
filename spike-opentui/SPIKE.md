# SPIKE: opentui bake-off (issue #109)

Timeboxed evaluation of replacing the React Ink TUI with OpenCode's opentui
stack. The interactive core of the dashboard — nav strip, world chips, the
log picker, one static tab, and the footer key hints — was rebuilt on
`@opentui/react` (React 19 binding over the native `@opentui/core` renderer)
and driven through the same behaviors the Ink specs cover.

**Verdict: the renderer is real and genuinely solves the hand-rolled
hit-testing problem — but for this dashboard the migration is not worth it
today. Steal the patterns; revisit when the TUI grows.**

## What was built

| File                  | Purpose                                                                                                                                                    |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/main.tsx`        | Bootstrap: `createCliRenderer` + `createRoot`. No tui-mode decision, no mouse enable/disable sequences, no resize subscriptions — all inside the renderer. |
| `src/app.tsx`         | Dashboard: nav strip + world chips (mouse), hero tiles, Session card, Tips ScrollBox, picker modal. ~330 lines vs the equivalent Ink sections.             |
| `src/commands.ts`     | Command registry (`id/title/keys/run`) + one matcher + footer hints derived from the same registry.                                                        |
| `test/spike.test.tsx` | 7 specs ported from the Ink suite's mouse/keyboard behaviors.                                                                                              |
| `test/preload.ts`     | OutputBusy frame-read workaround (ported from OpenCode).                                                                                                   |

Reuses `@zwift-log-parser/core` unchanged (`buildPickerChoices`,
`resolveStartDir`).

## Exit criteria

1. **Hit-testing without hand-computed spans — PASS.** Each nav tab / world
   chip is a `<text onMouseDown>`; the renderer's hit test fires the handler
   when a click lands on its cells. The Ink app's `navTabSpans`,
   `navWorldSpans`, TDZ refs, `navTargets.row + 6` offsets, and the header
   word-wrap estimate all disappear. Tests locate a label in the captured
   frame and click its first cell — coordinates are a consequence of layout,
   not duplicated span math.
2. **Declarative keybindings — PASS (registry), PARTIAL (library).** The
   command-registry pattern (OpenCode's keybind shape) is demonstrated, and
   footer hints derive from it so they can't drift. The full
   `@opentui/keymap` layer/mode system was not wired — it is renderer-
   agnostic (`Keymap<TTarget, TEvent>`) and adoptable in the Ink app
   independently; building the `KeymapHost` adapter is its own follow-up.
3. **Test harness — PASS, with quirks.** `testRender` + `mockMouse.click` +
   `mockInput.pressKey/typeText` + `waitForFrame`/`captureCharFrame` is at
   least as good as ink-testing-library, and tests render through the real
   layout engine. Two gotchas: (a) React flushes passive effects after the
   frame that first shows a key-opened modal, so typing right after
   `waitForFrame` can race the picker's `useKeyboard` subscription — a small
   settle delay fixes it; (b) an `act(...)` warning fires on input-driven
   state updates (cosmetic). Escape only reaches the app with the kitty
   keyboard protocol enabled (`useKittyKeyboard: {}`), which also switches
   key names to lowercase (`escape`, `return`, `up`, `down`).
4. **Native binaries — PASS on WSL; distribution note.** `bun install` pulled
   `core-linux-x64` + `core-linux-x64-musl`; all 8 platforms (win32 x64/arm64,
   darwin, linux±musl) are published as optional deps. They ship as npm
   deps — the native lib cannot be inlined into a JS bundle, so the CLI's
   package must declare them (no build-time bundling of the renderer).
5. **solid-js patch — N/A for the React binding.** OpenCode's `solid-js`
   patch (a `cleanNode` re-entrancy fix) only matters for the Solid binding.
   The React lane uses no Solid at all.
6. **web-tree-sitter peer — forced.** Bun auto-installs `web-tree-sitter`
   (hard peer of `@opentui/core`, ~10MB incl. wasm) even though a dashboard
   never uses it. Investigate a `bunfig.toml` `[install] peer` escape hatch
   or accept the weight. Not a blocker.

## Findings worth knowing before any decision

- **React's stale-closure trap, Solid's absence of it.** Memoizing the
  command registry captured `worldIndex`/`tab` at memo-creation time; the
  escape command then read the stale value and React bailed out of a no-op
  set. Fixed by building the registry per render (or ref indirection).
  Solid's fine-grained memos track state automatically and don't have this
  bug class — the same class the Ink app currently works around with
  `navTargetsRef`/`sessionsRef`. This is the single most honest argument for
  the Solid binding over the React one.
- **React binding is published but not dogfooded.** `@opentui/react` ships at
  the same version from the same repo, but OpenCode's own TUI is the Solid
  binding. The React lane sees less production mileage.
- **Overlay transparency:** absolutely-positioned overlays need an explicit
  `backgroundColor`, or the screen underneath bleeds through cell-by-cell.
- **Hit-targetable units are full renderables.** `<span>` text nodes cannot
  carry `onMouseDown` — each clickable run must be its own `<text>`.
- **The mouse/keyboard events flow through the real input pipeline** —
  `mockMouse` emits SGR sequences onto the renderer's stdin, so tests
  exercise the actual parser/hit-tester, not a mocked one.
- **Surfaced pre-existing breakage:** `tsc` is currently broken repo-wide
  (TS 6 `baseUrl` deprecation), and `core/src/lib/parser.ts` has a missing
  `launcherVersion` in a stats initializer. The fix is split out into its
  own PR (#112, issue #111) — until it lands, `bun run typecheck` in this
  spike surfaces that one core error (runtime is unaffected).

## Recommendation

**Keep Ink for now; adopt the patterns.** The pain opentui removes (hand
hit-testing) is real but small — two components in one file — while the cost
is real too: a 0.9.x framework, native binaries in the dependency tree, a
React binding without OpenCode-level dogfooding, and a rewrite of ~20
components plus their specs. The cheap, high-value moves available today:

1. Port the command registry + self-syncing footer hints into the Ink app.
2. Adopt `@opentui/keymap` (renderer-agnostic) for layered keybindings if
   interactions keep growing.
3. Copy the text-width utils (emoji-corrected `string-width`, `truncateWidth`)
   for Ink's string-rendered output.
4. Keep pulling logic into pure modules (tab math, layout budgets) — the
   repo already does this with `dashboard-layout.ts`.

Revisit opentui when (a) the React binding accumulates users beyond OpenCode,
or (b) the TUI grows features the renderer solves at scale — an interactive
log viewer (real ScrollBox, windowed lists) is the obvious trigger.

## Run it

```bash
cd spike-opentui
bun run dev -- --logfile /path/to/Log.txt   # interactive
bun test                                     # 7 specs
bun run typecheck                            # clean
```
