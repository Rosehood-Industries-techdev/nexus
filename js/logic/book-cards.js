// Suggests flashcards from the notes of a book. Only what the notes say is used, and the user checks every card.
const GAP = '____';
const MOST = 60;
const LINKS = '(?:is|are|was|were)';
const VAGUE = /^(?:it|this|that|there|he|she|they|we|you|i|what|which|who|here|these|those|one|if|when|because|but|and|so)\b/i;
const COMMON = new Set('about after again against always another around because before being between could different during every everything first great having important little makes making might never other others people really right should something sometimes still their there these thing things think those through under until where which while without would'.split(' '));

const tidy = text => text.replace(/\s+/g, ' ').trim();
const upper = text => text.charAt(0).toUpperCase() + text.slice(1);
const plain = text => tidy(text.replace(/^#+\s+/, '').replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').replace(/^\[[ x]\]\s*/i, '').replace(/\*\*|__|`/g, ''));

/** One thought as a card: { front, back, sure }. `sure` is false for a gap that is only a guess at the key word. */
function cardFrom(text) {
  const question = text.match(/^(.{4,}?\?)\s*(?:[-–—:=]\s*)?(\S.*)$/);
  if (question) return { front: question[1], back: upper(question[2]), sure: true };
  const pair = text.match(/^(.{2,60}?)(?:\s*=\s*|:\s+|\s+[-–—]\s+)(\S.*)$/);
  if (pair && !/^(?:page|p\.?|ch(?:apter)?\.?) ?\d+$/i.test(pair[1])) return { front: upper(pair[1]), back: upper(pair[2]), sure: true };
  const line = pair ? pair[2] : text;
  const means = line.match(/^(.{2,50}?) (?:means|stands for) (\S.*)$/i);
  if (means && !VAGUE.test(means[1])) return { front: `What does ${means[1].charAt(0).toLowerCase()}${means[1].slice(1)} mean?`.replace(/does ([a-z])([A-Z])/, (_, a, b) => `does ${a.toUpperCase()}${b}`), back: upper(means[2].replace(/\.$/, '')), sure: true };
  const is = line.match(new RegExp(`^((?:(?:the|a|an) )?[\\p{L}\\p{N}'’-]+(?: [\\p{L}\\p{N}'’-]+){0,3}) (${LINKS}) ((?:a|an|the|when|how|to)\\b.{6,})$`, 'iu'));
  if (is && !VAGUE.test(is[1])) return { front: `What ${is[2].toLowerCase()} ${/^(?:the|a|an) /i.test(is[1]) ? is[1].charAt(0).toLowerCase() + is[1].slice(1) : is[1]}?`, back: upper(is[3].replace(/\.$/, '')), sure: true };
  if (line.split(' ').length < 4) return null;
  const gap = (word, sure) => { const at = line.indexOf(word); return { front: `${line.slice(0, at)}${GAP}${line.slice(at + word.length)}`, back: word, sure }; };
  const quoted = line.match(/[“"]([^”"]{2,40})[”"]/);
  if (quoted) return gap(quoted[1], true);
  const number = line.match(/\d+(?:[.,]\d+)*(?: ?%| percent)?/);
  if (number) return gap(number[0], true);
  const name = line.slice(1).match(/(?<=\s)\p{Lu}[\p{L}'’-]{2,}(?: \p{Lu}[\p{L}'’-]+)*/u);
  if (name) return gap(name[0], true);
  const longest = (line.match(/[\p{L}-]{5,}/gu) || []).filter(w => !COMMON.has(w.toLowerCase())).sort((a, b) => b.length - a.length)[0];
  return longest ? gap(longest, false) : null;
}

/** Cards for the notes of a book, without the ones that are already in `known` (cards of the same deck). */
export function suggestCards(notes, known = []) {
  const seen = new Set(known.map(c => c.front.trim().toLowerCase()));
  const cards = [];
  const thoughts = String(notes || '').split('\n').filter(line => !/^\s*#+\s/.test(line)).map(plain).filter(Boolean)
    // A longer piece is cut into sentences, but a question stays with its answer.
    .flatMap(line => line.split(/(?<=[.!])\s+(?=[\p{Lu}“"])/u));
  for (const thought of thoughts) {
    const card = cardFrom(tidy(thought));
    if (!card || seen.has(card.front.toLowerCase())) continue;
    seen.add(card.front.toLowerCase());
    cards.push(card);
    if (cards.length === MOST) break;
  }
  return cards;
}
