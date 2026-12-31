// The directory of ready-made workout plans. Each exercise is [name, sets, reps], or [name, rounds, 'minutes'] when it goes by time.
// The muscles come from the name (logic/exercises.js). No weights: everyone fills in their own, and Nexus remembers them.
import { musclesFor } from './exercises.js';
import { fmtExact } from '../util.js';

const plan = (name, tip, rest, ...exercises) => ({
  name, tip, rest,
  exercises: exercises.map(([exercise, sets, amount]) => {
    const muscles = musclesFor(exercise);
    return { name: exercise, muscle: muscles[0] || '', muscles, ...(typeof amount === 'string' && { rounds: true }), sets, reps: Number(amount), weight: 0 };
  }),
});

export const PLAN_GROUPS = [
  { id: 'home', name: 'At home, no equipment', icon: 'home', plans: [
    plan('Home: first steps', 'Easy start for the whole body.', 60, ['Bodyweight squat', 2, 10], ['Knee push-up', 2, 8], ['Glute bridge', 2, 12], ['Bird dog', 2, 10], ['Plank', 2, '0.5']),
    plan('Home: whole body', 'When the first steps feel easy.', 60, ['Bodyweight squat', 3, 15], ['Push-up', 3, 10], ['Lunge', 3, 10], ['Superman', 3, 12], ['Mountain climber', 3, 20], ['Plank', 3, '0.5']),
    plan('Home: 10-minute sweat', 'Short and quick, for a busy day.', 20, ['Jumping jacks', 2, '0.75'], ['Bodyweight squat', 2, '0.75'], ['Mountain climber', 2, '0.75'], ['Burpee', 2, '0.5'], ['Plank', 2, '0.5']),
  ] },
  { id: 'gym', name: 'Gym strength', icon: 'dumbbell', plans: [
    plan('Gym: beginner', 'Machines, for the whole body. Two or three days a week.', 90, ['Leg press', 3, 12], ['Machine chest press', 3, 12], ['Lat pulldown', 3, 12], ['Leg curl', 3, 12], ['Dumbbell shoulder press', 3, 10], ['Plank', 3, '0.5']),
    plan('Gym: push', 'Chest, shoulders and triceps.', 90, ['Bench press', 4, 8], ['Overhead press', 3, 10], ['Incline dumbbell press', 3, 10], ['Lateral raise', 3, 15], ['Triceps pushdown', 3, 12]),
    plan('Gym: pull', 'Back and biceps.', 90, ['Barbell row', 4, 8], ['Lat pulldown', 3, 10], ['Seated row', 3, 12], ['Face pull', 3, 15], ['Barbell curl', 3, 12]),
    plan('Gym: legs', 'Quads, hamstrings, glutes and calves.', 120, ['Squat', 4, 8], ['Romanian deadlift', 3, 10], ['Leg press', 3, 12], ['Leg curl', 3, 12], ['Calf raise', 4, 15]),
    plan('Gym: strong 5×5', 'Heavier and fewer times. Learn the lifts first.', 180, ['Squat', 5, 5], ['Bench press', 5, 5], ['Barbell row', 5, 5]),
  ] },
  { id: 'dumbbells', name: 'Dumbbells and kettlebells', icon: 'dumbbell', plans: [
    plan('Dumbbells: whole body', 'One pair is enough.', 75, ['Goblet squat', 3, 12], ['Dumbbell bench press', 3, 10], ['Dumbbell row', 3, 10], ['Dumbbell shoulder press', 3, 10], ['Dumbbell curl', 2, 12]),
    plan('Kettlebell: basics', 'One kettlebell.', 60, ['Kettlebell swing', 4, 15], ['Goblet squat', 3, 10], ['Kettlebell row', 3, 10], ['Farmer\'s walk', 3, '0.5']),
  ] },
  { id: 'core', name: 'Core', icon: 'body', plans: [
    plan('Core: 10 minutes', 'On its own or after a workout.', 30, ['Dead bug', 2, 10], ['Crunch', 2, 15], ['Side plank', 2, '0.5'], ['Plank', 2, '0.5']),
    plan('Core: stronger', 'For when 10 minutes feels easy.', 45, ['Hanging leg raise', 3, 10], ['Ab wheel rollout', 3, 8], ['Russian twist', 3, 20], ['Plank', 3, '1']),
  ] },
  { id: 'boxing', name: 'Boxing', icon: 'target', plans: [
    plan('Boxing: first steps', 'No equipment. Rounds of 2 minutes.', 60, ['Boxing footwork', 2, '2'], ['Jab-cross', 2, '2'], ['Slips and rolls', 2, '2'], ['Shadow boxing', 2, '2']),
    plan('Boxing: heavy bag', 'Wrap your hands and wear gloves. Rounds of 3 minutes.', 60, ['Jump rope', 2, '3'], ['Shadow boxing', 1, '3'], ['Heavy bag', 4, '3'], ['Hooks and uppercuts', 2, '3']),
    plan('Boxing: strength', 'With your own body weight.', 60, ['Push-up', 3, 10], ['Bodyweight squat', 3, 15], ['Russian twist', 3, 20], ['Mountain climber', 3, 20], ['Shadow boxing', 2, '2']),
  ] },
  { id: 'running', name: 'Running and walking', icon: 'flame', plans: [
    plan('Running: walk and run', 'Never run before? Run a minute, then walk for the rest.', 90, ['Brisk walk', 1, '5'], ['Easy run', 8, '1'], ['Cool-down walk', 1, '5']),
    plan('Running: steady', 'Slow enough to talk.', 0, ['Brisk walk', 1, '5'], ['Easy run', 1, '20'], ['Cool-down walk', 1, '5']),
    plan('Running: intervals', 'Fast, then rest. For when 20 minutes is easy.', 120, ['Easy run', 1, '10'], ['Fast run', 6, '1'], ['Cool-down walk', 1, '5']),
    plan('Running: strong legs', 'Strength that helps runners.', 60, ['Split squat', 3, 10], ['Single-leg glute bridge', 3, 10], ['Calf raise', 3, 15], ['Side plank', 2, '0.5']),
  ] },
  { id: 'cycling', name: 'Cycling', icon: 'clock', plans: [
    plan('Cycling: easy ride', 'Outside or on an exercise bike.', 0, ['Easy cycling', 1, '30']),
    plan('Cycling: hills', 'Hard for 2 minutes, easy in between.', 120, ['Easy cycling', 1, '10'], ['Hard cycling', 5, '2'], ['Easy cycling', 1, '5']),
  ] },
  { id: 'swimming', name: 'Swimming', icon: 'drop', plans: [
    plan('Swimming: easy', 'Any stroke, with a rest at the wall.', 45, ['Easy swim', 6, '2'], ['Kicking swim with a board', 2, '2']),
    plan('Swimming: dry land', 'Strength for swimmers.', 60, ['Lat pulldown', 3, 12], ['Push-up', 3, 10], ['Superman', 3, 12], ['Flutter kicks', 3, 20], ['Plank', 3, '0.5']),
  ] },
  { id: 'soccer', name: 'Soccer', icon: 'star', plans: [
    plan('Soccer: speed', 'On a field or in the garden.', 60, ['Easy run', 1, '5'], ['Sprint 20 metres', 6, 1], ['Side shuffle run', 4, '0.5'], ['Box jump', 3, 8], ['Cool-down walk', 1, '5']),
    plan('Soccer: strong legs', 'Helps you kick, turn and stay on your feet.', 75, ['Split squat', 3, 10], ['Nordic curl', 3, 5], ['Side lunge', 3, 10], ['Calf raise', 3, 15], ['Side plank', 2, '0.5']),
  ] },
  { id: 'rugby', name: 'Rugby', icon: 'trophy', plans: [
    plan('Rugby: power', 'In the gym. Start light.', 120, ['Squat', 4, 6], ['Bench press', 4, 6], ['Barbell row', 4, 8], ['Farmer\'s walk', 3, '0.5'], ['Plank', 3, '0.75']),
    plan('Rugby: fitness', 'Short bursts, as in a match.', 45, ['Easy run', 1, '5'], ['Sprint 30 metres', 8, 1], ['Burpee', 3, 10], ['Bear crawl', 3, '0.5']),
  ] },
  { id: 'court', name: 'Tennis, padel, netball and basketball', icon: 'zap', plans: [
    plan('Court: quick feet', 'For changing direction fast.', 45, ['Jump rope', 3, '1'], ['Side shuffle run', 4, '0.5'], ['Side lunge', 3, 10], ['Squat jump', 3, 8], ['Calf raise', 3, 15]),
    plan('Court: arms and core', 'For stronger shots and passes.', 60, ['Push-up', 3, 10], ['Dumbbell row', 3, 12], ['Band external shoulder rotation', 3, 15], ['Russian twist', 3, 20], ['Woodchopper', 3, 12]),
  ] },
  { id: 'cricket', name: 'Cricket', icon: 'award', plans: [
    plan('Cricket: bat and bowl', 'Legs, back and a core that can turn.', 75, ['Goblet squat', 3, 10], ['Dumbbell row', 3, 12], ['Woodchopper', 3, 12], ['Band external shoulder rotation', 3, 15], ['Sprint 20 metres', 6, 1]),
  ] },
  { id: 'hiking', name: 'Hiking', icon: 'up', plans: [
    plan('Hiking: get ready', 'Two or three times a week before a big hike.', 60, ['Step-up', 3, 12], ['Walking lunge', 3, 10], ['Calf raise', 3, 15], ['Glute bridge', 3, 12], ['Brisk walk', 1, '20']),
  ] },
  { id: 'stretch', name: 'Stretching and easy days', icon: 'moon', plans: [
    plan('Stretching: whole body', 'Slowly, and never into pain.', 10, ['Chest stretch', 2, '0.5'], ['Hip flexor stretch', 2, '0.5'], ['Hamstring stretch', 2, '0.5'], ['Calf stretch', 2, '0.5'], ['Lower back stretch', 2, '0.5']),
    plan('Stretching: desk break', 'Five minutes away from the screen.', 5, ['Neck stretch', 2, '0.5'], ['Shoulder stretch', 2, '0.5'], ['Chest stretch', 2, '0.5'], ['Wrist stretch', 2, '0.5']),
  ] },
];
export const ALL_PLANS = PLAN_GROUPS.flatMap(g => g.plans);
/** A copy to keep, so changing it never changes the directory. */
export const planToKeep = ({ name, rest, exercises }) => ({ name, rest, exercises: exercises.map(e => ({ ...e, muscles: [...e.muscles] })) });

/** "3 × 10", or "2 × 30 s" and "1 × 20 min" when it goes by time. */
export const planAmount = e => `${e.sets} × ${!e.rounds ? e.reps : e.reps < 1 ? `${Math.round(e.reps * 60)} s` : `${fmtExact(e.reps)} min`}`;
