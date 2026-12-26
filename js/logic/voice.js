// Putting spoken words into written text.

/** "New line" and "new paragraph" are instructions, not words to write down. "A new line of shoes" is not one. */
const spoken = text => String(text || '').trim()
  .replace(/,?\s*(?<!\b(?:a|the|this|that|another|my|your|our|their|its|one)\s+)\bnew (line|paragraph)\b(?!\s+of\b)[,.!?;:]*\s*/gi, (_, kind) => (kind.toLowerCase() === 'line' ? '\n' : '\n\n'));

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
