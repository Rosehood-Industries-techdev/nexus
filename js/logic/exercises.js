// Which muscles an exercise mainly trains, worked out from its name, on the device. The first muscle is the main one.
// Rules instead of a long list, so "Smith machine squat" and "Dumbbell goblet squat" work without being written down.
// The order matters: the first rule that fits wins, so special cases come before general ones.

const RULES = [
  [/stretch|foam roll|mobility|yoga|adduct/, []], // no muscle of the body map, or no training
  // Boxing
  [/jab cross|one two/, ['shoulders', 'triceps', 'obliques']],
  [/\bjab\b/, ['shoulders', 'triceps']],
  [/^(rear |power |straight )?cross$|^(straight|cross) (right|left|punch)$|^(right|left) straight$/, ['shoulders', 'triceps', 'obliques']],
  [/upper ?cut/, ['shoulders', 'biceps', 'obliques']],
  [/\bhook\b(?! grip)|haymaker/, ['shoulders', 'obliques', 'chest']],
  [/body shot/, ['obliques', 'shoulders']],
  [/heavy bag(?! (carry|squat|clean|lunge))|punch(ing)? bag|bag work/, ['shoulders', 'cardio', 'obliques']],
  [/speed bag|speed ball|double end bag/, ['shoulders', 'forearms']],
  [/(focus?|boxing) (mitt|pad)|(mitt|pad) work|thai pad/, ['cardio', 'shoulders', 'triceps']],
  [/bob and weave|^slip\b|slip(ping)? (rope|and)|(boxing|defen[cs]e) (roll|slip|drill)|^(head movement|duck)/, ['obliques', 'quads']],
  [/box(ing|er) (footwork|shuffle|step)|^footwork/, ['cardio', 'calves']],
  [/shadow ?box|sparring|\bspar\b|kick ?boxing|muay thai|\bboxing\b|\bpunch(e|ing)?\b/, ['cardio', 'shoulders']],
  [/jump(ing)? (rope|jack)|skipping|burpee|elliptical|cross trainer|treadmill|stair|stepper|swim|\bhik(e|ing)\b/, ['cardio']],
  [/mountain climber/, ['abs', 'cardio']],
  [/battle rope/, ['shoulders', 'cardio']],
  [/calf|calve|heel raise|tibialis/, ['calves']],
  // Whole-body lifts
  [/thruster|wall ball|squat (to |and |into )?(overhead |shoulder )?press/, ['quads', 'glutes', 'shoulders']],
  [/clean/, ['quads', 'glutes', 'traps']],
  [/snatch/, ['glutes', 'quads', 'shoulders']],
  [/turkish|bear crawl/, ['shoulders', 'abs']],
  [/sled|tire flip/, ['quads', 'glutes']],
  // Arms
  [/farmer|suitcase carry/, ['forearms', 'traps']],
  [/wrist|\bgrip (trainer|squeeze)|gripper|dead hang|plate pinch/, ['forearms']],
  [/(leg|hamstring|ham) curl|nordic|glute ham/, ['hamstrings']],
  [/curl up/, ['abs']],
  [/reverse (grip )?(barbell |dumbbell |cable |ez bar )?curl|zottman/, ['forearms', 'biceps']],
  [/hammer curl/, ['biceps', 'forearms']],
  [/curl/, ['biceps']],
  [/(glute|leg|hip|donkey) kick ?back|donkey kick/, ['glutes']],
  [/tricep|skull ?crusher|push ?down|kick ?back|french press|jm press|overhead extension/, ['triceps']],
  [/(close grip|diamond|narrow).*(bench|press|push ?up)/, ['triceps', 'chest']],
  // Waist
  [/side (bend|plank|crunch)|russian|wood ?chop|oblique|twist|torso rotation|landmine rotation|heel (touch|tap)|windshield|bicycle/, ['obliques', 'abs']],
  [/pallof/, ['abs', 'obliques']],
  [/chest dip/, ['chest', 'triceps']],
  [/bench dip/, ['triceps']],
  [/\bdip\b/, ['triceps', 'chest']],
  // Hips and legs
  [/romanian|\brdl\b|(stiff|straight) leg(ged)? dead ?lift|good morning/, ['hamstrings', 'glutes']],
  [/(trap|hex) bar dead ?lift/, ['quads', 'glutes']],
  [/sumo dead ?lift/, ['glutes', 'quads']],
  [/dead ?lift|rack pull/, ['lowerBack', 'glutes', 'hamstrings']],
  [/swing|pull through/, ['glutes', 'hamstrings']],
  [/(side|lateral|lying side).*leg (raise|lift)|abduct|clam ?shell|fire hydrant|hip (thrust|bridge|extension)|\bbridge\b|frog pump|(band|monster|crab|lateral) walk/, ['glutes']],
  [/leg extension|wall sit|sissy/, ['quads']],
  [/squat|leg press|lunge|step ?up|pistol|box jump/, ['quads', 'glutes']],
  [/(back|hyper) ?extension|reverse hyper|superman|bird ?dog/, ['lowerBack', 'glutes']],
  // Back and shoulders
  [/renegade|plank row/, ['lats', 'abs']],
  [/upright row/, ['shoulders', 'traps']],
  [/face pull|pull ?apart/, ['shoulders', 'traps']],
  [/rear delt|reverse (cable |dumbbell |machine |pec )?(fl(y|ye|ie)|deck)/, ['shoulders']],
  [/shrug/, ['traps']],
  [/pull ?over/, ['lats', 'chest']],
  [/muscle ?up/, ['lats', 'triceps']],
  [/chin ?up/, ['lats', 'biceps']],
  [/pull ?up|pull ?down|lat pull/, ['lats']],
  [/\brow\b|pendlay/, ['lats', 'traps']],
  [/(lat|lateral|side|front|y|delt|shoulder) raise|deltoid|shoulder|overhead|military|arnold|\bohp\b|push press|jerk|pike push|handstand|landmine press|(seated|standing|strict|z) (barbell |dumbbell )?press/, ['shoulders']],
  // Belly, after "row", "raise" and "press" had their turn
  [/plank|crunch|sit ?up|(leg|knee) (raise|lift|tuck)|knee tuck|\bv ?up|toe to bar|toes to bar|hollow|roll ?out|\bab (wheel|roll)|flutter|dead ?bug|\bl sit|jack ?knife|dragon flag|\babs?\b|\bcore\b/, ['abs']],
  [/\b(run|running|jog|jogging|sprint|cycling|bike|biking|spinning|walk|walking|rowing|rower|cardio)\b/, ['cardio']],
  [/bench|push ?up|press ?up|chest|\bpec|fl(y|ye|ie)\b|cross ?over|floor press|incline|decline/, ['chest']],
  // Only a muscle's name
  [/quad/, ['quads']], [/hamstring/, ['hamstrings']], [/glute/, ['glutes']], [/\blat\b/, ['lats']], [/\btrap\b/, ['traps']], [/forearm/, ['forearms']], [/bicep/, ['biceps']], [/lower back/, ['lowerBack']],
];

/** Done in rounds of some minutes instead of sets of reps: boxing and jumping rope. Punches with a weight are ordinary sets. */
const IN_ROUNDS = /box(ing|er) (?!squat|jump)|boxing$|shadow ?box|sparring|\bspar\b|muay thai|\bjab\b|upper ?cut|\bhook\b(?! grip)|^(rear |power |straight )?cross$|^(straight|cross) (right|left|punch)$|body shot|heavy bag$|heavy bag work|punch(ing)? bag|bag work|speed bag|speed ball|double end bag|focus? mitt|(mitt|pad) work|thai pad|bob and weave|^slip\b|^head movement|^footwork|jump(ing)? rope|skipping|\bpunch(e|ing)?\b/;
export const inRounds = name => { const text = plain(name); return IN_ROUNDS.test(text) && !/dumbbell|cable|landmine|band|medicine|kettlebell|stretch/.test(text); };

/** Lower case, no punctuation, and "Curls" the same as "curl". */
const plain = name => String(name || '').toLowerCase().replace(/[^a-z]+/g, ' ').trim().split(' ')
  .map(w => (/(ch|ss)es$/.test(w) ? w.slice(0, -2) : /[^s]s$/.test(w) && (w.length > 3 || w === 'ups') ? w.slice(0, -1) : w)).join(' ');

const known = new Map();
/** The muscles for an exercise, the main one first, or [] if the name says nothing. */
export function musclesFor(name) {
  const text = plain(name);
  if (!text) return [];
  if (!known.has(text)) known.set(text, RULES.find(([rule]) => rule.test(text))?.[1] || []);
  return [...known.get(text)];
}

/** The same for "Squat", "squats" and "Squat ", to follow one exercise over time. */
export const exerciseKey = name => plain(name) || String(name || '').trim().toLowerCase();

/** The name in what was typed or pasted: "Barbell Squat" from a link to its page, with or without [ ] around the name. */
export function exerciseName(text) {
  const value = String(text || '').trim();
  const named = /\[([^\]]+)\]\(\s*https?:[^)]*\)?/i.exec(value);
  if (named) return named[1].trim();
  const link = /https?:\/\/\S+/i.exec(value);
  if (!link) return value;
  const before = value.slice(0, link.index).replace(/[\s:–-]+$/, '').trim();
  if (before) return before; // "Barbell Squat https://…"
  try {
    const words = decodeURIComponent(new URL(link[0]).pathname.split('/').filter(Boolean).at(-1) || '').replace(/\.\w+$/, '').replace(/[-_+\s]+/g, ' ').trim();
    return words ? words.replace(/(^| )[a-z]/g, c => c.toUpperCase()) : value;
  } catch {
    return value;
  }
}

/** Suggestions while typing. */
export const EXERCISE_NAMES = [
  'Bench press', 'Barbell bench press', 'Dumbbell bench press', 'Incline bench press', 'Incline dumbbell press', 'Decline bench press', 'Push-up', 'Chest fly', 'Cable crossover', 'Pec deck', 'Machine chest press',
  'Overhead press', 'Dumbbell shoulder press', 'Arnold press', 'Push press', 'Lateral raise', 'Front raise', 'Rear delt fly', 'Face pull', 'Upright row',
  'Barbell curl', 'Dumbbell curl', 'Hammer curl', 'Preacher curl', 'Cable curl', 'Reverse curl', 'Wrist curl', 'Farmer\'s walk',
  'Triceps pushdown', 'Overhead triceps extension', 'Skull crusher', 'Dips', 'Bench dip', 'Close-grip bench press', 'Diamond push-up',
  'Pull-up', 'Chin-up', 'Lat pulldown', 'Straight-arm pulldown', 'Barbell row', 'Dumbbell row', 'Seated row', 'T-bar row', 'Inverted row', 'Pullover', 'Shrug',
  'Deadlift', 'Sumo deadlift', 'Trap bar deadlift', 'Romanian deadlift', 'Good morning', 'Back extension', 'Superman',
  'Squat', 'Barbell squat', 'Front squat', 'Goblet squat', 'Hack squat', 'Bulgarian split squat', 'Leg press', 'Lunge', 'Walking lunge', 'Step-up', 'Leg extension', 'Wall sit',
  'Hip thrust', 'Glute bridge', 'Cable glute kickback', 'Hip abduction', 'Kettlebell swing', 'Leg curl', 'Calf raise', 'Seated calf raise',
  'Plank', 'Crunch', 'Sit-up', 'Hanging leg raise', 'Ab wheel rollout', 'Dead bug', 'Mountain climber', 'Russian twist', 'Side plank', 'Bicycle crunch', 'Woodchopper',
  'Clean and press', 'Power clean', 'Snatch', 'Thruster', 'Burpee', 'Running', 'Cycling', 'Rowing', 'Walking', 'Swimming', 'Jump rope', 'Stair climber', 'Elliptical',
  'Shadow boxing', 'Heavy bag', 'Speed bag', 'Double-end bag', 'Focus mitts', 'Pad work', 'Sparring', 'Jab', 'Cross', 'Jab-cross', 'Lead hook', 'Rear hook', 'Uppercut', 'Hooks and uppercuts', 'Body shots', 'Slips and rolls', 'Bob and weave', 'Boxing footwork', 'Kickboxing',
];

/** The muscles of a logged exercise. Before 1.1.14 only one was kept; if that one fits the name, the others count too. */
export function musclesOf(exercise) {
  if (Array.isArray(exercise.muscles)) return exercise.muscles;
  const found = musclesFor(exercise.name);
  return !exercise.muscle ? [] : found.includes(exercise.muscle) ? found : [exercise.muscle];
}

/** What the user chose themselves for an exercise, newest first: name in lower case → muscles. */
export function ownChoices(lists) {
  const own = new Map();
  for (const list of [...lists].sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')))) {
    for (const e of list.exercises || []) {
      const key = String(e.name || '').trim().toLowerCase();
      if (Array.isArray(e.muscles) && e.muscles.length && !own.has(key)) own.set(key, e.muscles);
    }
  }
  return own;
}
