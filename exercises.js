const EXERCISE_GROUPS = [
  { id: 'all', en: 'All', idLabel: 'Semua' },
  { id: 'chest', en: 'Chest', idLabel: 'Dada' },
  { id: 'back', en: 'Back', idLabel: 'Punggung' },
  { id: 'legs', en: 'Legs', idLabel: 'Kaki' },
  { id: 'shoulders', en: 'Shoulders', idLabel: 'Bahu' },
  { id: 'arms', en: 'Arms', idLabel: 'Lengan' },
  { id: 'core', en: 'Core', idLabel: 'Core' },
  { id: 'cardio', en: 'Cardio', idLabel: 'Kardio' }
];

const EXERCISES = [
  // Chest
  { id: 'bench_press', name: 'Bench Press (Barbell)', idName: 'Bench Press (Barbell)', group: 'chest', eq: 'Barbell' },
  { id: 'incline_db_press', name: 'Incline Bench Press (Dumbbell)', idName: 'Incline Press (Dumbbell)', group: 'chest', eq: 'Dumbbell' },
  { id: 'chest_fly_cable', name: 'Cable Chest Fly', idName: 'Cable Chest Fly', group: 'chest', eq: 'Cable' },
  { id: 'chest_press_machine', name: 'Chest Press (Machine)', idName: 'Chest Press (Mesin)', group: 'chest', eq: 'Machine' },
  { id: 'push_up', name: 'Push-Up', idName: 'Push-Up', group: 'chest', eq: 'Bodyweight' },
  { id: 'dips', name: 'Chest Dips', idName: 'Dips Dada', group: 'chest', eq: 'Bodyweight' },

  // Back
  { id: 'pull_up', name: 'Pull-Up', idName: 'Pull-Up', group: 'back', eq: 'Bodyweight' },
  { id: 'lat_pulldown', name: 'Lat Pulldown (Cable)', idName: 'Lat Pulldown (Kabel)', group: 'back', eq: 'Cable' },
  { id: 'barbell_row', name: 'Bent Over Row (Barbell)', idName: 'Bent Over Row (Barbell)', group: 'back', eq: 'Barbell' },
  { id: 'seated_cable_row', name: 'Seated Cable Row', idName: 'Seated Cable Row', group: 'back', eq: 'Cable' },
  { id: 'db_row', name: 'Single-Arm Row (Dumbbell)', idName: 'Row Satu Tangan (Dumbbell)', group: 'back', eq: 'Dumbbell' },
  { id: 'deadlift', name: 'Deadlift (Barbell)', idName: 'Deadlift (Barbell)', group: 'back', eq: 'Barbell' },
  { id: 'face_pull', name: 'Face Pull (Cable)', idName: 'Face Pull (Kabel)', group: 'back', eq: 'Cable' },

  // Legs
  { id: 'squat', name: 'Back Squat (Barbell)', idName: 'Back Squat (Barbell)', group: 'legs', eq: 'Barbell' },
  { id: 'leg_press', name: 'Leg Press (Machine)', idName: 'Leg Press (Mesin)', group: 'legs', eq: 'Machine' },
  { id: 'rdl', name: 'Romanian Deadlift (Barbell)', idName: 'Romanian Deadlift', group: 'legs', eq: 'Barbell' },
  { id: 'bulgarian_split_squat', name: 'Bulgarian Split Squat', idName: 'Bulgarian Split Squat', group: 'legs', eq: 'Dumbbell' },
  { id: 'leg_extension', name: 'Leg Extension (Machine)', idName: 'Leg Extension (Mesin)', group: 'legs', eq: 'Machine' },
  { id: 'leg_curl', name: 'Lying Leg Curl (Machine)', idName: 'Leg Curl (Mesin)', group: 'legs', eq: 'Machine' },
  { id: 'calf_raise', name: 'Standing Calf Raise', idName: 'Calf Raise Berdiri', group: 'legs', eq: 'Machine' },
  { id: 'hip_thrust', name: 'Hip Thrust (Barbell)', idName: 'Hip Thrust (Barbell)', group: 'legs', eq: 'Barbell' },

  // Shoulders
  { id: 'overhead_press', name: 'Overhead Press (Barbell)', idName: 'Overhead Press (Barbell)', group: 'shoulders', eq: 'Barbell' },
  { id: 'db_shoulder_press', name: 'Shoulder Press (Dumbbell)', idName: 'Shoulder Press (Dumbbell)', group: 'shoulders', eq: 'Dumbbell' },
  { id: 'lateral_raise', name: 'Lateral Raise (Dumbbell)', idName: 'Lateral Raise (Dumbbell)', group: 'shoulders', eq: 'Dumbbell' },
  { id: 'cable_lateral_raise', name: 'Lateral Raise (Cable)', idName: 'Lateral Raise (Kabel)', group: 'shoulders', eq: 'Cable' },
  { id: 'rear_delt_fly', name: 'Rear Delt Fly (Machine)', idName: 'Rear Delt Fly (Mesin)', group: 'shoulders', eq: 'Machine' },

  // Arms
  { id: 'barbell_curl', name: 'Bicep Curl (Barbell)', idName: 'Bicep Curl (Barbell)', group: 'arms', eq: 'Barbell' },
  { id: 'db_curl', name: 'Incline Curl (Dumbbell)', idName: 'Incline Curl (Dumbbell)', group: 'arms', eq: 'Dumbbell' },
  { id: 'hammer_curl', name: 'Hammer Curl (Dumbbell)', idName: 'Hammer Curl (Dumbbell)', group: 'arms', eq: 'Dumbbell' },
  { id: 'tricep_pushdown', name: 'Tricep Pushdown (Cable)', idName: 'Tricep Pushdown (Kabel)', group: 'arms', eq: 'Cable' },
  { id: 'overhead_tricep_ext', name: 'Overhead Tricep Ext (Cable)', idName: 'Overhead Tricep Ext', group: 'arms', eq: 'Cable' },
  { id: 'skullcrusher', name: 'Skullcrusher (EZ Bar)', idName: 'Skullcrusher (EZ Bar)', group: 'arms', eq: 'Barbell' },

  // Core
  { id: 'plank', name: 'Plank', idName: 'Plank', group: 'core', eq: 'Bodyweight' },
  { id: 'hanging_leg_raise', name: 'Hanging Leg Raise', idName: 'Hanging Leg Raise', group: 'core', eq: 'Bodyweight' },
  { id: 'cable_crunch', name: 'Cable Crunch', idName: 'Cable Crunch', group: 'core', eq: 'Cable' },
  { id: 'sit_up', name: 'Sit-Up', idName: 'Sit-Up', group: 'core', eq: 'Bodyweight' },

  // Cardio
  { id: 'treadmill_run', name: 'Running (Treadmill / Road)', idName: 'Lari (Treadmill / Outdoor)', group: 'cardio', eq: 'Cardio' },
  { id: 'cycling', name: 'Cycling / Spin Bike', idName: 'Sepeda Statis / Cycling', group: 'cardio', eq: 'Cardio' },
  { id: 'jump_rope', name: 'Jump Rope', idName: 'Lompat Tali', group: 'cardio', eq: 'Cardio' },
  { id: 'rowing_machine', name: 'Rowing Machine', idName: 'Mesin Rowing', group: 'cardio', eq: 'Cardio' }
];

const DEFAULT_ROUTINES = [
  {
    id: 'rt_push_a',
    name: 'Push // Vanguard Assault',
    rank: 'D-RANK',
    category: 'gym',
    exercises: [
      { id: 'bench_press', restSec: 120, sets: [{ type: 'W', kg: 40, reps: 10 }, { type: 'N', kg: 60, reps: 8 }, { type: 'N', kg: 60, reps: 8 }, { type: 'N', kg: 60, reps: 8 }] },
      { id: 'incline_db_press', restSec: 90, sets: [{ type: 'N', kg: 20, reps: 10 }, { type: 'N', kg: 20, reps: 10 }, { type: 'N', kg: 20, reps: 10 }] },
      { id: 'lateral_raise', restSec: 60, sets: [{ type: 'N', kg: 8, reps: 14 }, { type: 'N', kg: 8, reps: 14 }, { type: 'D', kg: 6, reps: 15 }] },
      { id: 'tricep_pushdown', restSec: 60, sets: [{ type: 'N', kg: 25, reps: 12 }, { type: 'N', kg: 25, reps: 12 }, { type: 'F', kg: 25, reps: 10 }] }
    ]
  },
  {
    id: 'rt_pull_a',
    name: 'Pull // Shadow Grip',
    rank: 'D-RANK',
    category: 'gym',
    exercises: [
      { id: 'lat_pulldown', restSec: 90, sets: [{ type: 'W', kg: 35, reps: 12 }, { type: 'N', kg: 55, reps: 10 }, { type: 'N', kg: 55, reps: 10 }, { type: 'N', kg: 55, reps: 8 }] },
      { id: 'seated_cable_row', restSec: 90, sets: [{ type: 'N', kg: 50, reps: 10 }, { type: 'N', kg: 50, reps: 10 }, { type: 'N', kg: 50, reps: 10 }] },
      { id: 'face_pull', restSec: 60, sets: [{ type: 'N', kg: 20, reps: 15 }, { type: 'N', kg: 20, reps: 15 }, { type: 'N', kg: 20, reps: 15 }] },
      { id: 'hammer_curl', restSec: 60, sets: [{ type: 'N', kg: 12, reps: 12 }, { type: 'N', kg: 12, reps: 12 }, { type: 'N', kg: 12, reps: 10 }] }
    ]
  },
  {
    id: 'rt_legs_a',
    name: 'Legs // Monarch Base',
    rank: 'C-RANK',
    category: 'gym',
    exercises: [
      { id: 'squat', restSec: 150, sets: [{ type: 'W', kg: 40, reps: 10 }, { type: 'N', kg: 70, reps: 8 }, { type: 'N', kg: 70, reps: 8 }, { type: 'N', kg: 70, reps: 8 }] },
      { id: 'rdl', restSec: 120, sets: [{ type: 'N', kg: 60, reps: 10 }, { type: 'N', kg: 60, reps: 10 }, { type: 'N', kg: 60, reps: 10 }] },
      { id: 'leg_extension', restSec: 60, sets: [{ type: 'N', kg: 40, reps: 12 }, { type: 'N', kg: 40, reps: 12 }, { type: 'D', kg: 30, reps: 12 }] },
      { id: 'calf_raise', restSec: 60, sets: [{ type: 'N', kg: 50, reps: 15 }, { type: 'N', kg: 50, reps: 15 }, { type: 'N', kg: 50, reps: 15 }] }
    ]
  },
  {
    id: 'rt_solo_daily',
    name: 'Shadow Trial // Bodyweight',
    rank: 'E-RANK',
    category: 'cardio',
    exercises: [
      { id: 'push_up', restSec: 60, sets: [{ type: 'N', kg: 0, reps: 20 }, { type: 'N', kg: 0, reps: 20 }, { type: 'N', kg: 0, reps: 20 }] },
      { id: 'sit_up', restSec: 60, sets: [{ type: 'N', kg: 0, reps: 25 }, { type: 'N', kg: 0, reps: 25 }, { type: 'N', kg: 0, reps: 25 }] },
      { id: 'plank', restSec: 60, sets: [{ type: 'N', kg: 0, reps: 60 }, { type: 'N', kg: 0, reps: 60 }] },
      { id: 'treadmill_run', restSec: 0, sets: [{ type: 'N', kg: 0, reps: 20 }] }
    ]
  }
];

function findExercise(id) {
  return EXERCISES.find(item => item.id === id) || { id, name: id, idName: id, group: 'other', eq: 'Other' };
}

function groupLabel(groupId, lang) {
  const found = EXERCISE_GROUPS.find(g => g.id === groupId);
  if (!found) return groupId.toUpperCase();
  return lang === 'en' ? found.en : found.idLabel;
}
