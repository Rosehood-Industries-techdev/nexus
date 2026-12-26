// Putting spoken words into written text.

/** "new line" and "new paragraph" are instructions, not words to write down. */
const spoken = text => String(text || '').trim()
  .replace(/[,.]?\s*\bnew paragraph\b[,.]?\s*/gi, '\n\n')
  .replace(/[,.]?\s*\bnew line\b[,.]?\s*/gi, '\n');

/** Adds what was said to `text` at `at`, with a space and a capital where they belong. Returns { text, at } with the place after it. */
export function insertSpoken(text, said, at = text.length) {
  const before = text.slice(0, at);
  const after = text.slice(at);
  let words = spoken(said).replace(/\n([a-z])/g, (_, c) => `\n${c.toUpperCase()}`);
  if (!words) return { text, at };
  if (/(^|[.!?]\s*|\n)$/.test(before) || /(^|\n)\s*([-*]|- \[.\])\s*$/.test(before)) words = words.charAt(0).toUpperCase() + words.slice(1);
  const gap = before && !/\s$/.test(before) && !/^[\s,.!?;:]/.test(words) ? ' ' : '';
  const end = after && !/^[\s,.!?;:]/.test(after) && !/\n$/.test(words) ? ' ' : '';
  return { text: before + gap + words + end + after, at: before.length + gap.length + words.length };
}
