# Comparison fixtures

Three synthetic sessions in real Zwift log format, used by
`comparison.spec.ts` to test the multi-log comparison pipeline end to end.
They are deliberately small (real logs run to MBs) and crafted so every
config-change path is exercised:

| File             | Log time         | Profile | Resolution | Shadow res | Avg FPS | Score |
| ---------------- | ---------------- | ------- | ---------- | ---------- | ------- | ----- |
| `session-01.txt` | 2026-01-08 21:09 | ultra   | 3840x2160  | 2048x2048  | 44.0    | 85 B  |
| `session-02.txt` | 2026-01-10 18:14 | high    | 2560x1440  | 2048x2048  | 58.2    | 98 A  |
| `session-03.txt` | 2026-01-12 20:54 | high    | 2560x1440  | 4096x4096  | 54.6    | 91 A  |

Consecutive differences: 01→02 changes profile and resolution (ΔFPS +14.2,
Δscore +13); 02→03 changes shadow resolution and adds network issues
(ΔFPS −3.6, Δscore −7). The GPU never changes, so `gpu` change detection is
covered by inline specs instead.

The single 1.8 MB `core/src/lib/__fixtures__/Log.txt` stays the fidelity
fixture for the parser itself.
