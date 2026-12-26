import stringWidth from 'string-width';
import stripAnsi from 'strip-ansi';

// ---------------------------------------------------------------------------
// Width-aware text helpers for Ink output. Ink renders to strings, so cell
// widths matter: padEnd/truncate by string length break on CJK and emoji.
// Pattern adopted from OpenCode's util/locale.ts + string-width utils
// (opentui spike, #109/#110).
// ---------------------------------------------------------------------------

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

function graphemes(text: string): string[] {
  return [...segmenter.segment(text)].map((part) => part.segment);
}

/** Visual cell width — ANSI codes ignored, CJK = 2, emoji-correct. */
export function textWidth(text: string): number {
  return stringWidth(stripAnsi(text));
}

/** Pads `text` to at least `width` cells — width-aware padEnd. */
export function padEndWidth(text: string, width: number, fill = ' '): string {
  const padding = Math.max(0, width - textWidth(text));
  return text + fill.repeat(Math.ceil(padding / textWidth(fill)));
}

/** First `width` cells of `text` — grapheme-safe, never cuts mid-grapheme. */
export function takeWidth(text: string, width: number): string {
  let result = '';
  let used = 0;
  for (const grapheme of graphemes(text)) {
    const cellWidth = textWidth(grapheme);
    if (used + cellWidth > width) break;
    result += grapheme;
    used += cellWidth;
  }
  return result;
}

/** Truncates to `width` cells, appending `ellipsis` when cut. */
export function truncateWidth(
  text: string,
  width: number,
  ellipsis = '…',
): string {
  if (textWidth(text) <= width) return text;
  const ellipsisWidth = textWidth(ellipsis);
  if (width <= ellipsisWidth) return takeWidth(ellipsis, width);
  return takeWidth(text, width - ellipsisWidth) + ellipsis;
}

/** Keeps both ends of `text` within `width` cells — ellipsis in the middle
 * (long paths, file names with meaningful tails). */
export function truncateMiddle(
  text: string,
  width: number,
  ellipsis = '…',
): string {
  if (textWidth(text) <= width) return text;
  const ellipsisWidth = textWidth(ellipsis);
  if (width <= ellipsisWidth) return takeWidth(ellipsis, width);
  const head = Math.floor((width - ellipsisWidth) / 2);
  const tail = width - ellipsisWidth - head;
  return takeWidth(text, head) + ellipsis + takeWidthRight(text, tail);
}

/** Last `width` cells of `text` — grapheme-safe. */
function takeWidthRight(text: string, width: number): string {
  let result = '';
  let used = 0;
  for (const grapheme of graphemes(text).reverse()) {
    const cellWidth = textWidth(grapheme);
    if (used + cellWidth > width) break;
    result = grapheme + result;
    used += cellWidth;
  }
  return result;
}
