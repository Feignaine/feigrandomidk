const SUPABASE_URL = 'https://wmpeiiauqbnqtswqdqlk.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_KCJlw-8yqBvwtgtZHPUmLg_TJlJ-UMC';
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

const toast = document.querySelector('#toast');
const accountOverlay = document.querySelector('#accountOverlay');
const localProfileKey = 'feigProfilesV1';
const SET_TYPES = ['N', 'W', 'D', 'F'];

let user = null;
let profile = null;
let workouts = [];
let routines = [];
let lang = localStorage.getItem('feigLang') || 'en';
let activeTab = 'status';

// Live workout logger state
let activeSession = null;
let sessionTimerId = null;
let restTimerId = null;
let restRemaining = 0;
let restTotal = 0;

// Picker / routine draft state
let pickerTarget = 'logger'; // 'logger' | 'routine'
let pickerGroup = 'all';
let editingRoutineId = null;
let routineDraft = [];

// Guild / Community state
let guildLeaderboard = [];
let guildFeed = [];
let guildBoss = { total_damage: 0, total_sessions: 0, contributors: [] };
let guildSort = 'xp'; // 'xp' | '7d'
let guildLoaded = false;
let currentDetailSession = null;
let lastClearSummary = null;

const WEEKLY_BOSSES = [
  { name: 'Igris, Blood-Red Commander', hp: 20000 },
  { name: 'Iron Shadow Golem', hp: 25000 },
  { name: 'Baruka, Ice Elf Lord', hp: 30000 },
  { name: 'Kaisel, Sky Wyvern', hp: 35000 }
];

function todayJakarta() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date()).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function dateKeyJakarta(input) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date(input)).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function say(message) {
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(say._t);
  say._t = setTimeout(() => toast.classList.remove('show'), 2500);
}

function formatDuration(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatKg(val) {
  const n = Math.round(Number(val) || 0);
  return n.toLocaleString(lang === 'en' ? 'en-US' : 'id-ID');
}

function epley1RM(kg, reps) {
  const w = Number(kg) || 0;
  const r = Number(reps) || 0;
  if (w <= 0 || r <= 0) return 0;
  if (r === 1) return w;
  return w * (1 + r / 30);
}

function parseWorkoutPayload(row) {
  if (!row.notes) return null;
  const trimmed = row.notes.trim();
  if (!trimmed.startsWith('{"v":1,')) return null;
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && parsed.v === 1 && Array.isArray(parsed.ex)) return parsed;
    return null;
  } catch {
    return null;
  }
}

function getAllParsedSessions() {
  return workouts.map(row => {
    const payload = parseWorkoutPayload(row);
    if (payload) {
      return {
        row,
        title: payload.t || activityName(row.activity_type),
        volume: Number(payload.vol) || 0,
        setsCount: Number(payload.sc) || 0,
        prs: Array.isArray(payload.prs) ? payload.prs : [],
        exercises: payload.ex,
        isRich: true
      };
    }
    return {
      row,
      title: activityName(row.activity_type),
      volume: 0,
      setsCount: 0,
      prs: [],
      exercises: [],
      isRich: false,
      plainNote: row.notes || ''
    };
  });
}

function activityName(type) {
  const labels = {
    gym: ['Strength training / gym', 'Latihan beban / gym'],
    run: ['Running', 'Lari'],
    cardio: ['Cardio', 'Kardio'],
    sport: ['Sports', 'Olahraga'],
    other: ['Other', 'Lainnya']
  };
  return labels[type]?.[lang === 'en' ? 0 : 1] || type;
}

function routinesStorageKey() {
  return `feigRoutinesV2_${user ? user.id : 'guest'}`;
}

function loadRoutines() {
  try {
    const raw = localStorage.getItem(routinesStorageKey());
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length) {
        routines = parsed;
        return;
      }
    }
  } catch {}
  routines = JSON.parse(JSON.stringify(DEFAULT_ROUTINES));
}

function saveRoutines() {
  try {
    localStorage.setItem(routinesStorageKey(), JSON.stringify(routines));
  } catch {}
}

function getLastSetsForExercise(exId) {
  const sessions = getAllParsedSessions();
  for (const s of sessions) {
    if (!s.isRich) continue;
    const found = s.exercises.find(e => e.id === exId);
    if (found && Array.isArray(found.s) && found.s.length) {
      return found.s;
    }
  }
  return [];
}

function getBest1RMForExercise(exId, excludeLatest = false) {
  const sessions = getAllParsedSessions();
  let best = 0;
  let bestWeight = 0;
  sessions.forEach((s, idx) => {
    if (excludeLatest && idx === 0) return;
    if (!s.isRich) return;
    const found = s.exercises.find(e => e.id === exId);
    if (!found || !Array.isArray(found.s)) return;
    found.s.forEach(set => {
      const [kg, reps] = [Number(set[1]) || 0, Number(set[2]) || 0];
      const est = epley1RM(kg, reps);
      if (est > best) best = est;
      if (kg > bestWeight) bestWeight = kg;
    });
  });
  return { best1RM: best, bestWeight };
}

function computeStreak() {
  const days = new Set(workouts.map(w => dateKeyJakarta(w.performed_at)));
  if (!days.size) return 0;
  let streak = 0;
  const now = new Date();
  for (let i = 0; i < 60; i++) {
    const d = new Date(now.getTime() - i * 86400000);
    const key = dateKeyJakarta(d);
    if (days.has(key)) streak++;
    else if (i > 0) break;
  }
  return streak;
}

function rankInfo(totalXp) {
  const level = 4 + Math.floor(totalXp / 500);
  let tier = RANK_TIERS[0];
  let nextTier = RANK_TIERS[1] || null;
  for (let i = 0; i < RANK_TIERS.length; i++) {
    if (level >= RANK_TIERS[i].minLevel) {
      tier = RANK_TIERS[i];
      nextTier = RANK_TIERS[i + 1] || null;
    }
  }
  return {
    level,
    rank: tier.rank,
    title: lang === 'en' ? tier.titleEn : tier.titleId,
    next: nextTier ? nextTier.rank : 'MAX',
    nextLevel: nextTier ? nextTier.minLevel : null,
    xpBonus: tier.xpBonus,
    auraClass: tier.auraClass
  };
}

function setLanguage(next) {
  lang = next;
  localStorage.setItem('feigLang', lang);
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-en]').forEach(el => {
    el.innerHTML = lang === 'en' ? el.dataset.en : el.dataset.id;
  });
  document.querySelector('#languageToggle').textContent = lang === 'en' ? 'EN / ID' : 'ID / EN';
  document.querySelector('#registerName').placeholder = lang === 'en' ? 'Hunter name' : 'Nama hunter';
  document.querySelector('#registerEmail').placeholder = lang === 'en' ? 'Email address' : 'Alamat email';
  document.querySelector('#registerPassword').placeholder = lang === 'en' ? 'Password (8+ characters)' : 'Kata sandi (min. 8 karakter)';
  document.querySelector('#loginEmail').placeholder = lang === 'en' ? 'Email address' : 'Alamat email';
  document.querySelector('#loginPassword').placeholder = lang === 'en' ? 'Password' : 'Kata sandi';
  document.querySelector('#pickerSearch').placeholder = lang === 'en' ? 'Search exercise...' : 'Cari gerakan...';
  document.querySelector('#routineNameInput').placeholder = lang === 'en' ? 'Routine name (e.g. Push Day)' : 'Nama rutinitas (mis. Push Day)';
  render();
}

function switchTab(tab) {
  activeTab = tab;
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === `view-${tab}`));
  document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (tab === 'progress') renderProgress();
  if (tab === 'history') renderHistory();
  if (tab === 'workout') renderRoutines();
  if (tab === 'guild') void loadGuild();
}

function render() {
  if (profile && profile.questDate !== todayJakarta()) {
    profile.questDate = todayJakarta();
    profile.completed = [];
    void saveProfile();
  }
  const completed = profile?.completed || [];
  const total = profile ? Number(profile.xpTotal) || 320 : 320;
  const { level, rank, title, next, nextLevel, xpBonus, auraClass } = rankInfo(total);
  const progress = total % 500;

  const hunterCard = document.querySelector('#hunterCard');
  if (hunterCard) {
    hunterCard.classList.remove('rank-e', 'rank-d', 'rank-c', 'rank-b', 'rank-a', 'rank-s');
    hunterCard.classList.add(auraClass);
  }

  document.querySelector('#xpLabel').textContent = `${progress} / 500 XP`;
  document.querySelector('#xpNextLabel').textContent = next === 'MAX'
    ? 'MAX RANK'
    : `${lang === 'en' ? 'NEXT RANK' : 'RANK BERIKUT'}: ${next} (LV ${nextLevel})`;
  document.querySelector('#xpBar').style.width = `${progress / 5}%`;
  document.querySelector('#levelLabel').textContent = `LEVEL ${String(level).padStart(2, '0')}`;
  document.querySelector('#rankLetter').textContent = rank;
  document.querySelector('#rankTitle').textContent = title;
  document.querySelector('#xpBonusBadge').textContent = `${lang === 'en' ? 'XP BONUS' : 'BONUS XP'}: +${Math.round(xpBonus * 100)}%`;
  document.querySelector('#hunterNamePill').textContent = profile ? profile.name.toUpperCase() : 'GUEST';
  document.querySelector('#accountButton .profile-label').textContent = profile ? profile.name : 'ACCOUNT';
  document.querySelector('#closeAccountBtn').hidden = !profile;

  renderQuests(level, completed);
  renderRankLadder(level, rank);

  const current = document.querySelector('#accountCurrent');
  current.hidden = !profile;
  current.textContent = profile ? (lang === 'en' ? `Signed in as ${profile.name}` : `Masuk sebagai ${profile.name}`) : '';
  document.querySelector('#logoutButton').hidden = !profile;

  // Weekly stats
  const weekAgo = Date.now() - 7 * 86400000;
  const parsed = getAllParsedSessions();
  const weekSessions = parsed.filter(s => new Date(s.row.performed_at).getTime() >= weekAgo);
  const weekMin = weekSessions.reduce((sum, s) => sum + (Number(s.row.duration_minutes) || 0), 0);
  const weekVol = weekSessions.reduce((sum, s) => sum + s.volume, 0);

  document.querySelector('#statSessions').textContent = weekSessions.length;
  document.querySelector('#statMinutes').textContent = weekMin;
  document.querySelector('#statVolume').textContent = formatKg(weekVol);
  document.querySelector('#statStreak').textContent = computeStreak();

  renderAttributeBars(weekSessions);
  renderRoutines();
  renderHistory();
  renderProgress();
}

function renderQuests(level, completed) {
  const list = document.querySelector('#questList');
  list.replaceChildren();
  const unlocked = RANK_QUESTS.filter(q => level >= q.minLevel);
  const nextLocked = RANK_QUESTS.filter(q => level < q.minLevel);
  const nextMin = nextLocked.length ? nextLocked[0].minLevel : null;
  const preview = nextMin ? nextLocked.filter(q => q.minLevel === nextMin).slice(0, 2) : [];

  const doneCount = unlocked.filter(q => completed.includes(q.id)).length;
  document.querySelector('#questCount').textContent =
    `${doneCount} / ${unlocked.length} ${lang === 'en' ? 'COMPLETE' : 'SELESAI'}`;

  unlocked.forEach(q => {
    const label = document.createElement('label');
    label.className = 'quest';

    const cb = document.createElement('input');
    cb.className = 'check';
    cb.type = 'checkbox';
    cb.checked = completed.includes(q.id);
    cb.onchange = async () => {
      if (!user || !profile) {
        cb.checked = false;
        accountMode('register');
        accountOverlay.classList.add('open');
        return;
      }
      const prevRank = rankInfo(Number(profile.xpTotal) || 320).rank;
      const set = new Set(profile.completed || []);
      if (cb.checked && !set.has(q.id)) {
        set.add(q.id);
        profile.xpTotal = (Number(profile.xpTotal) || 320) + q.xp;
      } else if (!cb.checked && set.has(q.id)) {
        set.delete(q.id);
        profile.xpTotal = Math.max(320, (Number(profile.xpTotal) || 320) - q.xp);
      }
      profile.completed = [...set];
      profile.questDate = todayJakarta();
      const newRank = rankInfo(profile.xpTotal).rank;
      render();
      await saveProfile();
      if (cb.checked && newRank !== prevRank) {
        say(lang === 'en'
          ? `RANK UP! You reached ${newRank}-Rank! New quests & rewards unlocked!`
          : `RANK UP! Kamu naik ke Rank ${newRank}! Misi & reward baru terbuka!`);
      } else {
        say(lang === 'en'
          ? (cb.checked ? `Quest complete! +${q.xp} XP` : 'Quest unchecked.')
          : (cb.checked ? `Misi selesai! +${q.xp} XP` : 'Misi dibuka kembali.'));
      }
    };

    const copy = document.createElement('span');
    copy.className = 'quest-copy';
    const b = document.createElement('b');
    const badge = document.createElement('span');
    badge.className = `rank-q-badge rank-${q.rank}`;
    badge.textContent = q.rank;
    b.append(badge, document.createTextNode(lang === 'en' ? q.en : q.idLabel));
    const sm = document.createElement('small');
    sm.textContent = lang === 'en' ? q.subEn : q.subId;
    copy.append(b, sm);

    const xp = document.createElement('span');
    xp.className = 'xp-tag';
    xp.textContent = `+${q.xp} XP`;

    label.append(cb, copy, xp);
    list.append(label);
  });

  preview.forEach(q => {
    const row = document.createElement('div');
    row.className = 'quest locked';
    const lock = document.createElement('span');
    lock.textContent = '🔒';
    lock.style.fontSize = '15px';
    lock.style.width = '19px';
    lock.style.textAlign = 'center';

    const copy = document.createElement('span');
    copy.className = 'quest-copy';
    const b = document.createElement('b');
    const badge = document.createElement('span');
    badge.className = `rank-q-badge rank-${q.rank}`;
    badge.textContent = q.rank;
    b.append(badge, document.createTextNode(lang === 'en' ? q.en : q.idLabel));
    const sm = document.createElement('small');
    sm.textContent = lang === 'en'
      ? `Unlocks at ${q.rank}-Rank (Lv ${q.minLevel})`
      : `Terbuka di Rank ${q.rank} (Lv ${q.minLevel})`;
    copy.append(b, sm);

    const xp = document.createElement('span');
    xp.className = 'xp-tag';
    xp.textContent = `+${q.xp} XP`;

    row.append(lock, copy, xp);
    list.append(row);
  });
}

function renderRankLadder(level, currentRank) {
  const wrap = document.querySelector('#rankLadder');
  if (!wrap) return;
  wrap.replaceChildren();

  RANK_TIERS.forEach(tier => {
    const isUnlocked = level >= tier.minLevel;
    const isCurrent = tier.rank === currentRank;
    const card = document.createElement('article');
    card.className = `rank-tier-card${isUnlocked ? ' unlocked' : ''}${isCurrent ? ' current' : ''}`;

    const top = document.createElement('div');
    top.className = 'rank-tier-top';
    const letter = document.createElement('span');
    letter.className = 'rank-tier-letter';
    letter.textContent = `${tier.rank}-RANK`;

    const status = document.createElement('span');
    status.className = 'rank-tier-status';
    if (isCurrent) status.textContent = lang === 'en' ? 'CURRENT' : 'SAAT INI';
    else if (isUnlocked) status.textContent = lang === 'en' ? 'UNLOCKED' : 'TERBUKA';
    else status.textContent = `LV ${tier.minLevel}`;

    top.append(letter, status);

    const title = document.createElement('div');
    title.className = 'rank-tier-title';
    title.textContent = lang === 'en' ? tier.titleEn : tier.titleId;

    const reward = document.createElement('div');
    reward.className = 'rank-tier-reward';
    reward.textContent = lang === 'en' ? tier.rewardEn : tier.rewardId;

    card.append(top, title, reward);
    wrap.append(card);
  });
}

function renderAttributeBars(weekSessions) {
  const counts = { upper: 0, lower: 0, cardio: 0, discipline: profile?.completed?.length || 0 };
  weekSessions.forEach(s => {
    if (!s.isRich) {
      if (s.row.activity_type === 'gym') counts.upper += 4;
      else counts.cardio += 4;
      return;
    }
    s.exercises.forEach(ex => {
      const info = findExercise(ex.id);
      const setCount = Array.isArray(ex.s) ? ex.s.length : 0;
      if (info.group === 'legs') counts.lower += setCount;
      else if (info.group === 'cardio') counts.cardio += Math.max(1, setCount);
      else counts.upper += setCount;
    });
  });

  const rows = [
    { label: 'STR (Upper)', val: Math.min(100, counts.upper * 5), text: `${counts.upper} sets`, cls: '' },
    { label: 'AGI (Legs)', val: Math.min(100, counts.lower * 7), text: `${counts.lower} sets`, cls: 'violet' },
    { label: 'END (Cardio)', val: Math.min(100, counts.cardio * 12), text: `${counts.cardio} sess`, cls: 'lime' },
    { label: 'FOC (Quests)', val: Math.min(100, Math.round((counts.discipline / 3) * 100)), text: `${counts.discipline}/3 today`, cls: 'orange' }
  ];

  const container = document.querySelector('#attrBars');
  container.replaceChildren();
  rows.forEach(r => {
    const row = document.createElement('div');
    row.className = 'attr-row';
    const head = document.createElement('div');
    head.className = 'attr-row-head';
    const l = document.createElement('span');
    l.textContent = r.label;
    const b = document.createElement('b');
    b.textContent = r.text;
    head.append(l, b);
    const track = document.createElement('div');
    track.className = 'bar-track';
    const fill = document.createElement('div');
    fill.className = `bar-fill ${r.cls}`;
    fill.style.width = `${Math.max(4, r.val)}%`;
    track.append(fill);
    row.append(head, track);
    container.append(row);
  });
}

function renderRoutines() {
  const grid = document.querySelector('#routineGrid');
  grid.replaceChildren();
  routines.forEach(rt => {
    const card = document.createElement('article');
    card.className = 'routine-card';

    const head = document.createElement('div');
    head.className = 'routine-head';
    const h3 = document.createElement('h3');
    h3.textContent = rt.name;
    const chip = document.createElement('span');
    chip.className = 'rank-chip';
    chip.textContent = rt.rank || 'D-RANK';
    head.append(h3, chip);

    const preview = document.createElement('div');
    preview.className = 'routine-preview';
    const names = (rt.exercises || []).map(e => {
      const info = findExercise(e.id);
      return `${lang === 'en' ? info.name : info.idName} (${(e.sets || []).length}×)`;
    });
    preview.textContent = names.length ? names.join(' · ') : (lang === 'en' ? 'No exercises yet' : 'Belum ada gerakan');

    const actions = document.createElement('div');
    actions.className = 'routine-actions';
    const startBtn = document.createElement('button');
    startBtn.className = 'btn primary sm';
    startBtn.type = 'button';
    startBtn.textContent = lang === 'en' ? 'Start Routine' : 'Mulai Rutinitas';
    startBtn.onclick = () => startWorkoutFromRoutine(rt);

    const editBtn = document.createElement('button');
    editBtn.className = 'btn sm';
    editBtn.type = 'button';
    editBtn.textContent = '✎';
    editBtn.title = 'Edit';
    editBtn.onclick = () => openRoutineModal(rt);

    const delBtn = document.createElement('button');
    delBtn.className = 'btn sm danger';
    delBtn.type = 'button';
    delBtn.textContent = '✕';
    delBtn.title = 'Delete';
    delBtn.onclick = () => {
      routines = routines.filter(item => item.id !== rt.id);
      saveRoutines();
      renderRoutines();
      say(lang === 'en' ? 'Routine deleted.' : 'Rutinitas dihapus.');
    };

    actions.append(startBtn, editBtn, delBtn);
    card.append(head, preview, actions);
    grid.append(card);
  });
}

function renderHistory() {
  const list = document.querySelector('#historyList');
  list.replaceChildren();
  const sessions = getAllParsedSessions();
  document.querySelector('#historyTotalLabel').textContent = `${sessions.length} ${lang === 'en' ? 'SESSIONS' : 'SESI'}`;

  if (!sessions.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = lang === 'en' ? 'No workouts logged yet. Start your first dungeon!' : 'Belum ada latihan tercatat. Mulai dungeon pertamamu!';
    list.append(empty);
    return;
  }

  sessions.forEach(s => {
    const card = document.createElement('article');
    card.className = 'history-card';
    card.onclick = () => openDetailModal(s);

    const top = document.createElement('div');
    top.className = 'history-top';
    const left = document.createElement('div');
    const title = document.createElement('h3');
    title.textContent = s.title;
    const date = document.createElement('div');
    date.className = 'history-date';
    date.textContent = new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'id-ID', {
      timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short'
    }).format(new Date(s.row.performed_at));
    left.append(title, date);
    top.append(left);

    if (s.prs.length) {
      const prBadge = document.createElement('span');
      prBadge.className = 'chip pr';
      prBadge.textContent = `★ ${s.prs.length} PR`;
      top.append(prBadge);
    }

    const metrics = document.createElement('div');
    metrics.className = 'history-metrics';
    const m1 = document.createElement('div');
    m1.innerHTML = `<small>${lang === 'en' ? 'TIME' : 'DURASI'}</small><b>${s.row.duration_minutes}m</b>`;
    const m2 = document.createElement('div');
    m2.innerHTML = `<small>VOLUME</small><b>${s.volume ? formatKg(s.volume) + ' kg' : '—'}</b>`;
    const m3 = document.createElement('div');
    m3.innerHTML = `<small>SETS</small><b>${s.setsCount || '—'}</b>`;
    metrics.append(m1, m2, m3);

    const chips = document.createElement('div');
    chips.className = 'chip-row';
    if (s.isRich) {
      s.exercises.slice(0, 4).forEach(ex => {
        const info = findExercise(ex.id);
        const c = document.createElement('span');
        c.className = 'chip';
        c.textContent = `${lang === 'en' ? info.name : info.idName} · ${(ex.s || []).length}`;
        chips.append(c);
      });
      if (s.exercises.length > 4) {
        const more = document.createElement('span');
        more.className = 'chip';
        more.textContent = `+${s.exercises.length - 4}`;
        chips.append(more);
      }
    } else if (s.plainNote) {
      const c = document.createElement('span');
      c.className = 'chip';
      c.textContent = s.plainNote;
      chips.append(c);
    }

    card.append(top, metrics, chips);
    list.append(card);
  });
}

function renderProgress() {
  const sessions = getAllParsedSessions();

  // 1. 7-day volume bar chart
  const chart = document.querySelector('#weeklyVolumeChart');
  chart.replaceChildren();
  const buckets = [];
  const now = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86400000);
    const key = dateKeyJakarta(d);
    const label = new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'id-ID', { timeZone: 'Asia/Jakarta', weekday: 'short' }).format(d).slice(0, 2).toUpperCase();
    const daySessions = sessions.filter(s => dateKeyJakarta(s.row.performed_at) === key);
    const vol = daySessions.reduce((sum, s) => sum + (s.volume || s.row.duration_minutes * 10), 0);
    buckets.push({ label, vol, rawVol: daySessions.reduce((sum, s) => sum + s.volume, 0) });
  }
  const maxVol = Math.max(100, ...buckets.map(b => b.vol));
  buckets.forEach(b => {
    const col = document.createElement('div');
    col.className = 'chart-col';
    const val = document.createElement('small');
    val.textContent = b.rawVol ? (b.rawVol >= 1000 ? `${(b.rawVol / 1000).toFixed(1)}k` : `${b.rawVol}`) : '';
    const bar = document.createElement('div');
    bar.className = `bar${b.vol ? '' : ' empty'}`;
    bar.style.height = `${b.vol ? Math.max(10, Math.round((b.vol / maxVol) * 100)) : 4}%`;
    const lbl = document.createElement('span');
    lbl.textContent = b.label;
    col.append(val, bar, lbl);
    chart.append(col);
  });

  // 2. Weekly sets by muscle
  const weekAgo = Date.now() - 7 * 86400000;
  const muscleCounts = { chest: 0, back: 0, legs: 0, shoulders: 0, arms: 0, core: 0, cardio: 0 };
  sessions.filter(s => new Date(s.row.performed_at).getTime() >= weekAgo).forEach(s => {
    if (!s.isRich) return;
    s.exercises.forEach(ex => {
      const g = findExercise(ex.id).group;
      if (g in muscleCounts) muscleCounts[g] += (ex.s || []).length;
    });
  });
  const mContainer = document.querySelector('#muscleBars');
  mContainer.replaceChildren();
  const maxSets = Math.max(6, ...Object.values(muscleCounts));
  Object.entries(muscleCounts).forEach(([g, count]) => {
    const row = document.createElement('div');
    row.className = 'attr-row';
    const head = document.createElement('div');
    head.className = 'attr-row-head';
    const l = document.createElement('span');
    l.textContent = groupLabel(g, lang);
    const b = document.createElement('b');
    b.textContent = `${count} sets`;
    head.append(l, b);
    const track = document.createElement('div');
    track.className = 'bar-track';
    const fill = document.createElement('div');
    fill.className = 'bar-fill';
    fill.style.width = `${count ? Math.max(5, Math.round((count / maxSets) * 100)) : 0}%`;
    track.append(fill);
    row.append(head, track);
    mContainer.append(row);
  });

  // 3. Exercise progression selector
  const select = document.querySelector('#progressExerciseSelect');
  const loggedIds = new Set();
  sessions.forEach(s => {
    if (!s.isRich) return;
    s.exercises.forEach(ex => loggedIds.add(ex.id));
  });
  const prevChoice = select.value;
  select.replaceChildren();
  const pool = loggedIds.size ? [...loggedIds] : ['bench_press', 'squat', 'deadlift'];
  pool.forEach(id => {
    const info = findExercise(id);
    const opt = document.createElement('option');
    opt.value = id;
    opt.textContent = lang === 'en' ? info.name : info.idName;
    select.append(opt);
  });
  if (pool.includes(prevChoice)) select.value = prevChoice;
  renderExerciseTrend(select.value);
}

function renderExerciseTrend(exId) {
  const sessions = getAllParsedSessions().slice().reverse();
  const points = [];
  let bestWeight = 0;
  let best1RM = 0;
  sessions.forEach(s => {
    if (!s.isRich) return;
    const found = s.exercises.find(e => e.id === exId);
    if (!found || !Array.isArray(found.s) || !found.s.length) return;
    let sessBest1RM = 0;
    found.s.forEach(set => {
      const kg = Number(set[1]) || 0;
      const reps = Number(set[2]) || 0;
      if (kg > bestWeight) bestWeight = kg;
      const est = epley1RM(kg, reps);
      if (est > sessBest1RM) sessBest1RM = est;
      if (est > best1RM) best1RM = est;
    });
    points.push({ date: dateKeyJakarta(s.row.performed_at).slice(5), val: Math.round(sessBest1RM) });
  });

  document.querySelector('#prBestWeight').textContent = bestWeight ? `${bestWeight} kg` : '—';
  document.querySelector('#prBest1RM').textContent = best1RM ? `${Math.round(best1RM)} kg` : '—';
  document.querySelector('#prSessions').textContent = points.length;

  const wrap = document.querySelector('#exerciseTrendChart');
  if (points.length < 1) {
    wrap.innerHTML = `<div style="text-align:center;color:var(--muted);font-size:12px;padding:18px">${lang === 'en' ? 'Log this exercise to unlock its 1RM trend graph.' : 'Catat gerakan ini untuk melihat grafik tren 1RM.'}</div>`;
    return;
  }

  const w = 520;
  const h = 150;
  const pad = 24;
  const minV = Math.min(...points.map(p => p.val)) * 0.9;
  const maxV = Math.max(...points.map(p => p.val)) * 1.1 || 10;
  const coords = points.map((p, i) => {
    const x = points.length === 1 ? w / 2 : pad + (i / (points.length - 1)) * (w - pad * 2);
    const y = h - pad - ((p.val - minV) / Math.max(1, maxV - minV)) * (h - pad * 2);
    return { x, y, ...p };
  });
  const polyline = coords.map(c => `${c.x},${c.y}`).join(' ');
  const dots = coords.map(c => `<circle cx="${c.x}" cy="${c.y}" r="4.5" fill="#6df0ff" stroke="#070a12" stroke-width="2"/><text x="${c.x}" y="${c.y - 10}" fill="#eef4ff" font-size="10" font-family="DM Mono" text-anchor="middle">${c.val}</text><text x="${c.x}" y="${h - 6}" fill="#8292ae" font-size="9" font-family="DM Mono" text-anchor="middle">${c.date}</text>`).join('');
  wrap.innerHTML = `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block"><polyline fill="none" stroke="#6df0ff" stroke-width="2.5" points="${polyline}"/>${dots}</svg>`;
}

// ==========================================
// LIVE WORKOUT LOGGER (HEVY STYLE)
// ==========================================
function startWorkoutFromRoutine(rt) {
  if (activeSession && !confirm(lang === 'en' ? 'Replace active workout?' : 'Ganti sesi latihan yang sedang berjalan?')) return;
  activeSession = {
    title: rt ? rt.name : (lang === 'en' ? 'Evening Dungeon' : 'Latihan Malam'),
    category: rt?.category || 'gym',
    startedAt: Date.now(),
    exercises: rt ? (rt.exercises || []).map(ex => {
      const prev = getLastSetsForExercise(ex.id);
      return {
        id: ex.id,
        restSec: ex.restSec ?? 90,
        sets: (ex.sets || []).map((st, idx) => ({
          type: st.type || 'N',
          kg: prev[idx] ? prev[idx][1] : (st.kg ?? ''),
          reps: prev[idx] ? prev[idx][2] : (st.reps ?? ''),
          done: false
        }))
      };
    }) : []
  };
  openLogger();
}

function openLogger() {
  if (!activeSession) return;
  document.querySelector('#loggerTitle').value = activeSession.title;
  document.querySelector('#loggerOverlay').classList.add('open');
  document.querySelector('#resumePill').hidden = true;
  renderLogger();
  if (!sessionTimerId) {
    sessionTimerId = setInterval(updateLoggerStats, 1000);
  }
  updateLoggerStats();
}

function minimizeLogger() {
  document.querySelector('#loggerOverlay').classList.remove('open');
  if (activeSession) document.querySelector('#resumePill').hidden = false;
}

function updateLoggerStats() {
  if (!activeSession) return;
  const sec = Math.max(0, Math.floor((Date.now() - activeSession.startedAt) / 1000));
  const formatted = formatDuration(sec);
  document.querySelector('#loggerDuration').textContent = formatted;
  document.querySelector('#resumeTimer').textContent = formatted;

  let vol = 0;
  let doneSets = 0;
  activeSession.exercises.forEach(ex => {
    ex.sets.forEach(st => {
      if (st.done) {
        doneSets++;
        vol += (Number(st.kg) || 0) * (Number(st.reps) || 0);
      }
    });
  });
  document.querySelector('#loggerVolume').textContent = `${formatKg(vol)} kg`;
  document.querySelector('#loggerSets').textContent = doneSets;
}

function renderLogger() {
  const container = document.querySelector('#loggerExercises');
  container.replaceChildren();
  if (!activeSession) return;

  if (!activeSession.exercises.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = lang === 'en' ? 'Tap "+ Add Exercise" below to start logging sets.' : 'Ketuk "+ Tambah Gerakan" di bawah untuk mulai mencatat set.';
    container.append(empty);
    return;
  }

  activeSession.exercises.forEach((ex, exIdx) => {
    const info = findExercise(ex.id);
    const prevSets = getLastSetsForExercise(ex.id);

    const card = document.createElement('div');
    card.className = 'ex-card';

    const head = document.createElement('div');
    head.className = 'ex-card-head';
    const titleWrap = document.createElement('div');
    const h4 = document.createElement('h4');
    h4.textContent = lang === 'en' ? info.name : info.idName;
    const sub = document.createElement('small');
    sub.textContent = `${groupLabel(info.group, lang)} · ${info.eq}`;
    titleWrap.append(h4, sub);

    const tools = document.createElement('div');
    tools.className = 'ex-tools';
    const restSel = document.createElement('select');
    restSel.className = 'rest-select';
    [0, 30, 60, 90, 120, 150, 180].forEach(sec => {
      const opt = document.createElement('option');
      opt.value = sec;
      opt.textContent = sec === 0 ? 'OFF' : `${sec}s`;
      if (Number(ex.restSec) === sec) opt.selected = true;
      restSel.append(opt);
    });
    restSel.onchange = () => { ex.restSec = Number(restSel.value); };

    const rmBtn = document.createElement('button');
    rmBtn.className = 'icon-btn';
    rmBtn.type = 'button';
    rmBtn.textContent = '✕';
    rmBtn.onclick = () => {
      activeSession.exercises.splice(exIdx, 1);
      renderLogger();
      updateLoggerStats();
    };

    tools.append(restSel, rmBtn);
    head.append(titleWrap, tools);

    const thead = document.createElement('div');
    thead.className = 'set-table-head';
    thead.innerHTML = '<span>SET</span><span>PREV</span><span>KG</span><span>REPS</span><span>✓</span>';

    card.append(head, thead);

    ex.sets.forEach((st, sIdx) => {
      const row = document.createElement('div');
      row.className = `set-row${st.done ? ' done' : ''}`;

      const typeBtn = document.createElement('button');
      typeBtn.className = 'set-type-btn';
      typeBtn.type = 'button';
      typeBtn.dataset.type = st.type;
      typeBtn.textContent = st.type === 'N' ? String(sIdx + 1) : st.type;
      typeBtn.title = 'Tap to change set type (Normal / Warmup / Drop / Failure)';
      typeBtn.onclick = () => {
        const nextIdx = (SET_TYPES.indexOf(st.type) + 1) % SET_TYPES.length;
        st.type = SET_TYPES[nextIdx];
        renderLogger();
      };

      const prevCell = document.createElement('div');
      prevCell.className = 'prev-cell';
      if (prevSets[sIdx]) {
        prevCell.textContent = `${prevSets[sIdx][1]}kg × ${prevSets[sIdx][2]}`;
      } else {
        prevCell.textContent = '—';
      }

      const kgInput = document.createElement('input');
      kgInput.className = 'set-input';
      kgInput.type = 'number';
      kgInput.inputMode = 'decimal';
      kgInput.min = '0';
      kgInput.step = '0.5';
      kgInput.placeholder = '0';
      kgInput.value = st.kg === '' || st.kg === undefined ? '' : st.kg;
      kgInput.oninput = () => { st.kg = kgInput.value === '' ? '' : Number(kgInput.value); updateLoggerStats(); };

      const repsInput = document.createElement('input');
      repsInput.className = 'set-input';
      repsInput.type = 'number';
      repsInput.inputMode = 'numeric';
      repsInput.min = '0';
      repsInput.placeholder = '0';
      repsInput.value = st.reps === '' || st.reps === undefined ? '' : st.reps;
      repsInput.oninput = () => { st.reps = repsInput.value === '' ? '' : Number(repsInput.value); updateLoggerStats(); };

      const doneBtn = document.createElement('button');
      doneBtn.className = `set-done-btn${st.done ? ' checked' : ''}`;
      doneBtn.type = 'button';
      doneBtn.textContent = '✓';
      doneBtn.onclick = () => {
        st.done = !st.done;
        row.classList.toggle('done', st.done);
        doneBtn.classList.toggle('checked', st.done);
        updateLoggerStats();
        // Auto rest timer (skip on Drop sets, just like Hevy!)
        if (st.done && ex.restSec > 0 && st.type !== 'D') {
          startRestTimer(ex.restSec);
        }
      };

      row.append(typeBtn, prevCell, kgInput, repsInput, doneBtn);
      card.append(row);
    });

    const foot = document.createElement('div');
    foot.className = 'ex-card-foot';
    const addSetBtn = document.createElement('button');
    addSetBtn.className = 'btn sm full';
    addSetBtn.type = 'button';
    addSetBtn.textContent = lang === 'en' ? '＋ Add Set' : '＋ Tambah Set';
    addSetBtn.onclick = () => {
      const last = ex.sets[ex.sets.length - 1];
      ex.sets.push({ type: 'N', kg: last ? last.kg : '', reps: last ? last.reps : '', done: false });
      renderLogger();
    };
    foot.append(addSetBtn);
    if (ex.sets.length > 1) {
      const remSetBtn = document.createElement('button');
      remSetBtn.className = 'btn sm';
      remSetBtn.type = 'button';
      remSetBtn.textContent = '−';
      remSetBtn.onclick = () => {
        ex.sets.pop();
        renderLogger();
        updateLoggerStats();
      };
      foot.append(remSetBtn);
    }

    card.append(foot);
    container.append(card);
  });
}

// Rest timer with soft Web Audio beep
function playBeep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    setTimeout(() => { osc.stop(); ctx.close(); }, 180);
  } catch {}
}

function startRestTimer(seconds) {
  clearInterval(restTimerId);
  restTotal = seconds;
  restRemaining = seconds;
  document.querySelector('#restBar').hidden = false;
  updateRestDisplay();
  restTimerId = setInterval(() => {
    restRemaining--;
    if (restRemaining <= 0) {
      stopRestTimer();
      playBeep();
      say(lang === 'en' ? 'Rest complete! Next set.' : 'Istirahat selesai! Lanjut set.');
      return;
    }
    updateRestDisplay();
  }, 1000);
}

function updateRestDisplay() {
  document.querySelector('#restTimeDisplay').textContent = formatDuration(Math.max(0, restRemaining));
  const pct = restTotal > 0 ? Math.max(0, Math.min(100, (restRemaining / restTotal) * 100)) : 0;
  document.querySelector('#restProgressFill').style.width = `${pct}%`;
}

function stopRestTimer() {
  clearInterval(restTimerId);
  restTimerId = null;
  document.querySelector('#restBar').hidden = true;
}

async function finishWorkout() {
  if (!activeSession) return;
  if (!user || !profile) {
    say(lang === 'en' ? 'Sign in first to save your workout.' : 'Masuk akun dulu untuk menyimpan latihan.');
    accountMode('login');
    accountOverlay.classList.add('open');
    return;
  }

  const title = document.querySelector('#loggerTitle').value.trim() || 'Workout';
  const durationMin = Math.max(1, Math.min(600, Math.round((Date.now() - activeSession.startedAt) / 60000)));
  const cleanedEx = [];
  let totalVol = 0;
  let totalSets = 0;
  const prs = [];

  activeSession.exercises.forEach(ex => {
    const completedSets = ex.sets.filter(s => s.done);
    if (!completedSets.length) return;
    const prevBest = getBest1RMForExercise(ex.id).best1RM;
    let sessionBest = 0;
    const compactSets = completedSets.map(s => {
      const kg = Number(s.kg) || 0;
      const reps = Number(s.reps) || 0;
      totalVol += kg * reps;
      totalSets++;
      const est = epley1RM(kg, reps);
      if (est > sessionBest) sessionBest = est;
      return [s.type, kg, reps];
    });
    if (prevBest > 0 && sessionBest > prevBest + 0.5) {
      prs.push(findExercise(ex.id).name);
    }
    cleanedEx.push({ id: ex.id, s: compactSets });
  });

  if (!totalSets) {
    say(lang === 'en' ? 'Check off at least 1 set before finishing.' : 'Centang minimal 1 set sebelum selesai.');
    return;
  }

  const prevInfo = rankInfo(Number(profile.xpTotal) || 320);
  const baseXp = Math.min(250, 40 + totalSets * 8 + prs.length * 25);
  const xpEarned = Math.round(baseXp * (1 + prevInfo.xpBonus));
  const payload = JSON.stringify({
    v: 1,
    t: title,
    vol: Math.round(totalVol),
    sc: totalSets,
    prs,
    ex: cleanedEx
  });

  const btn = document.querySelector('#finishWorkoutBtn');
  btn.disabled = true;
  try {
    const { data, error } = await supabaseClient.from('workout_logs').insert({
      user_id: user.id,
      activity_type: activeSession.category || 'gym',
      duration_minutes: durationMin,
      notes: payload
    }).select('id,activity_type,duration_minutes,notes,performed_at').single();
    if (error) throw error;

    workouts.unshift(data);
    profile.questDate = todayJakarta();
    const completedSet = new Set(profile.completed || []);
    const weekAgo = Date.now() - 7 * 86400000;
    const weekSessionsCount = workouts.filter(w => new Date(w.performed_at).getTime() >= weekAgo).length;
    const hasCardioEx = activeSession.category === 'cardio' || activeSession.category === 'run' || cleanedEx.some(e => findExercise(e.id).group === 'cardio');
    const streakNow = computeStreak();

    const autoCheck = {
      'Move your body for 20 minutes': totalSets >= 1,
      d_sets_12: totalSets >= 12,
      c_vol_3000: totalVol >= 3000,
      c_cardio_20: hasCardioEx && durationMin >= 20,
      b_pr: prs.length >= 1,
      b_streak_3: streakNow >= 3,
      a_heavy_50: durationMin >= 50,
      a_week_4: weekSessionsCount >= 4,
      s_trial_6000: totalVol >= 6000
    };

    const autoCompletedQuests = [];
    let questXpBonus = 0;
    const currentLevel = prevInfo.level;
    RANK_QUESTS.forEach(q => {
      if (currentLevel >= q.minLevel && !completedSet.has(q.id) && autoCheck[q.id]) {
        completedSet.add(q.id);
        autoCompletedQuests.push(q);
        questXpBonus += q.xp;
      }
    });

    profile.completed = [...completedSet];
    const totalXpGained = xpEarned + questXpBonus;
    profile.xpTotal = (Number(profile.xpTotal) || 320) + totalXpGained;
    const newInfo = rankInfo(profile.xpTotal);
    const rankedUp = newInfo.rank !== prevInfo.rank;
    await saveProfile();

    stopRestTimer();
    clearInterval(sessionTimerId);
    sessionTimerId = null;
    activeSession = null;
    document.querySelector('#loggerOverlay').classList.remove('open');
    document.querySelector('#resumePill').hidden = true;

    render();

    // Dungeon Clear summary modal
    document.querySelector('#clearTitle').textContent = title;
    document.querySelector('#clearDuration').textContent = `${durationMin} min`;
    document.querySelector('#clearVolume').textContent = `${formatKg(totalVol)} kg`;
    document.querySelector('#clearSets').textContent = totalSets;
    document.querySelector('#clearXP').textContent = prevInfo.xpBonus > 0
      ? `+${totalXpGained} XP (+${Math.round(prevInfo.xpBonus * 100)}%)`
      : `+${totalXpGained} XP`;
    const prWrap = document.querySelector('#clearPRs');
    prWrap.replaceChildren();
    if (rankedUp) {
      const rChip = document.createElement('span');
      rChip.className = 'chip pr';
      rChip.textContent = `▲ RANK UP: ${newInfo.rank}-RANK (${newInfo.title})`;
      prWrap.append(rChip);
    }
    autoCompletedQuests.forEach(q => {
      const qChip = document.createElement('span');
      qChip.className = 'chip pr';
      qChip.textContent = `✓ ${lang === 'en' ? q.en : q.idLabel} (+${q.xp} XP)`;
      prWrap.append(qChip);
    });
    prs.forEach(name => {
      const chip = document.createElement('span');
      chip.className = 'chip pr';
      chip.textContent = `★ NEW PR: ${name}`;
      prWrap.append(chip);
    });
    lastClearSummary = {
      hunterName: profile.name,
      rank: newInfo.rank,
      title,
      durationMin,
      volume: Math.round(totalVol),
      sets: totalSets,
      xpEarned: totalXpGained,
      prs
    };
    document.querySelector('#clearOverlay').classList.add('open');
  } catch (err) {
    say(lang === 'en' ? `Save failed: ${err.message}` : `Gagal simpan: ${err.message}`);
  } finally {
    btn.disabled = false;
  }
}

// ==========================================
// EXERCISE PICKER & ROUTINE BUILDER
// ==========================================
function openPicker(target) {
  pickerTarget = target;
  pickerGroup = 'all';
  document.querySelector('#pickerSearch').value = '';
  renderPicker();
  document.querySelector('#pickerOverlay').classList.add('open');
}

function renderPicker() {
  const pills = document.querySelector('#pickerGroups');
  pills.replaceChildren();
  EXERCISE_GROUPS.forEach(g => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `pill${pickerGroup === g.id ? ' active' : ''}`;
    b.textContent = lang === 'en' ? g.en : g.idLabel;
    b.onclick = () => { pickerGroup = g.id; renderPicker(); };
    pills.append(b);
  });

  const q = document.querySelector('#pickerSearch').value.trim().toLowerCase();
  const list = document.querySelector('#pickerList');
  list.replaceChildren();
  EXERCISES.filter(ex => {
    if (pickerGroup !== 'all' && ex.group !== pickerGroup) return false;
    if (!q) return true;
    return ex.name.toLowerCase().includes(q) || ex.idName.toLowerCase().includes(q) || ex.group.includes(q);
  }).forEach(ex => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'picker-item';
    const left = document.createElement('div');
    const b = document.createElement('b');
    b.textContent = lang === 'en' ? ex.name : ex.idName;
    const sm = document.createElement('small');
    sm.textContent = `${groupLabel(ex.group, lang)} · ${ex.eq}`;
    left.append(b, sm);
    const plus = document.createElement('span');
    plus.style.color = 'var(--cyan)';
    plus.textContent = '＋';
    btn.append(left, plus);
    btn.onclick = () => {
      if (pickerTarget === 'logger' && activeSession) {
        const prev = getLastSetsForExercise(ex.id);
        activeSession.exercises.push({
          id: ex.id,
          restSec: 90,
          sets: prev.length
            ? prev.slice(0, 3).map(p => ({ type: 'N', kg: p[1], reps: p[2], done: false }))
            : [{ type: 'N', kg: '', reps: 10, done: false }, { type: 'N', kg: '', reps: 10, done: false }, { type: 'N', kg: '', reps: 10, done: false }]
        });
        renderLogger();
      } else if (pickerTarget === 'routine') {
        routineDraft.push({
          id: ex.id,
          restSec: 90,
          sets: [{ type: 'N', kg: 0, reps: 10 }, { type: 'N', kg: 0, reps: 10 }, { type: 'N', kg: 0, reps: 10 }]
        });
        renderRoutineDraft();
      }
      document.querySelector('#pickerOverlay').classList.remove('open');
    };
    list.append(btn);
  });
}

function openRoutineModal(rt = null) {
  editingRoutineId = rt ? rt.id : null;
  document.querySelector('#routineModalTitle').textContent = rt
    ? (lang === 'en' ? 'Edit Routine' : 'Edit Rutinitas')
    : (lang === 'en' ? 'New Routine' : 'Rutinitas Baru');
  document.querySelector('#routineNameInput').value = rt ? rt.name : '';
  document.querySelector('#routineRankInput').value = rt ? (rt.rank || 'D-RANK') : 'D-RANK';
  routineDraft = rt ? JSON.parse(JSON.stringify(rt.exercises || [])) : [];
  renderRoutineDraft();
  document.querySelector('#routineOverlay').classList.add('open');
}

function renderRoutineDraft() {
  const wrap = document.querySelector('#routineExercisesDraft');
  wrap.replaceChildren();
  routineDraft.forEach((ex, idx) => {
    const info = findExercise(ex.id);
    const row = document.createElement('div');
    row.className = 'picker-item';
    const left = document.createElement('div');
    const b = document.createElement('b');
    b.textContent = lang === 'en' ? info.name : info.idName;
    const sm = document.createElement('small');
    sm.textContent = `${(ex.sets || []).length} sets`;
    left.append(b, sm);
    const controls = document.createElement('div');
    controls.style.display = 'flex';
    controls.style.gap = '6px';
    const addS = document.createElement('button');
    addS.type = 'button';
    addS.className = 'btn sm';
    addS.textContent = '+Set';
    addS.onclick = () => { ex.sets.push({ type: 'N', kg: 0, reps: 10 }); renderRoutineDraft(); };
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'btn sm danger';
    rm.textContent = '✕';
    rm.onclick = () => { routineDraft.splice(idx, 1); renderRoutineDraft(); };
    controls.append(addS, rm);
    row.append(left, controls);
    wrap.append(row);
  });
}

function openDetailModal(session) {
  currentDetailSession = session;
  document.querySelector('#detailTitle').textContent = session.title;
  document.querySelector('#detailMeta').textContent =
    `${new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'full', timeStyle: 'short' }).format(new Date(session.row.performed_at))} · ${session.row.duration_minutes} min` +
    (session.volume ? ` · ${formatKg(session.volume)} kg` : '');
  const body = document.querySelector('#detailBody');
  body.replaceChildren();
  if (!session.isRich) {
    const p = document.createElement('p');
    p.textContent = session.plainNote || (lang === 'en' ? 'No additional details.' : 'Tidak ada catatan tambahan.');
    body.append(p);
  } else {
    session.exercises.forEach(ex => {
      const info = findExercise(ex.id);
      const wrap = document.createElement('div');
      wrap.className = 'detail-ex';
      const h4 = document.createElement('h4');
      h4.textContent = lang === 'en' ? info.name : info.idName;
      wrap.append(h4);
      (ex.s || []).forEach((st, i) => {
        const line = document.createElement('div');
        line.className = 'detail-set';
        const l = document.createElement('span');
        l.textContent = `Set ${i + 1} (${st[0]})`;
        const r = document.createElement('b');
        r.textContent = `${st[1]} kg × ${st[2]}`;
        line.append(l, r);
        wrap.append(line);
      });
      body.append(wrap);
    });
  }
  document.querySelector('#detailOverlay').classList.add('open');
}

// ==========================================
// HEVY CSV IMPORT
// ==========================================
function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || (ch === '\r' && next === '\n')) {
      row.push(field);
      if (row.some(cell => cell.trim() !== '')) rows.push(row);
      row = [];
      field = '';
      if (ch === '\r') i++;
    } else if (ch === '\r') {
      row.push(field);
      if (row.some(cell => cell.trim() !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length || row.length) {
    row.push(field);
    if (row.some(cell => cell.trim() !== '')) rows.push(row);
  }
  return rows;
}

function mapHevySetType(raw) {
  const v = (raw || '').trim().toLowerCase();
  if (v.startsWith('warm')) return 'W';
  if (v.startsWith('drop')) return 'D';
  if (v.startsWith('fail')) return 'F';
  return 'N';
}

function mapHevyExerciseId(title) {
  const clean = (title || '').trim();
  const low = clean.toLowerCase();
  const exact = EXERCISES.find(e => e.name.toLowerCase() === low || e.idName.toLowerCase() === low);
  if (exact) return exact.id;
  const fuzzy = EXERCISES.find(e => {
    const base = e.name.toLowerCase().replace(/\s*\(.*?\)\s*/g, '').trim();
    return base.length >= 5 && (low.includes(base) || base.includes(low.replace(/\s*\(.*?\)\s*/g, '').trim()));
  });
  return fuzzy ? fuzzy.id : clean;
}

function parseHevyDate(str) {
  if (!str) return null;
  const d = new Date(str);
  if (!Number.isNaN(d.getTime())) return d;
  const normalized = str.replace(',', '').trim();
  const d2 = new Date(normalized);
  if (!Number.isNaN(d2.getTime())) return d2;
  return null;
}

async function importHevyCSV(file) {
  if (!user || !profile) {
    say(lang === 'en' ? 'Sign in first to import workouts.' : 'Masuk akun dulu untuk import latihan.');
    accountMode('login');
    accountOverlay.classList.add('open');
    return;
  }

  const btn = document.querySelector('#importHevyBtn');
  btn.disabled = true;
  try {
    const text = await file.text();
    const rows = parseCSV(text);
    if (rows.length < 2) {
      say(lang === 'en' ? 'CSV file is empty.' : 'File CSV kosong.');
      return;
    }

    const headers = rows[0].map(h => h.trim().toLowerCase());
    const idx = name => headers.indexOf(name);
    const iTitle = idx('title');
    const iStart = idx('start_time');
    const iEnd = idx('end_time');
    const iEx = idx('exercise_title');
    const iType = idx('set_type');
    const iKg = idx('weight_kg');
    const iLbs = idx('weight_lbs');
    const iReps = idx('reps');

    if (iStart < 0 || iEx < 0) {
      say(lang === 'en' ? 'Not a valid Hevy workouts CSV.' : 'Format CSV bukan export latihan Hevy.');
      return;
    }

    // Group by workout session
    const groups = new Map();
    for (let r = 1; r < rows.length; r++) {
      const cols = rows[r];
      const title = (iTitle >= 0 ? cols[iTitle] : '')?.trim() || 'Hevy Workout';
      const startRaw = (cols[iStart] || '').trim();
      const endRaw = (iEnd >= 0 ? cols[iEnd] : '')?.trim() || '';
      const exTitle = (cols[iEx] || '').trim();
      if (!startRaw || !exTitle) continue;

      const key = `${title}__${startRaw}`;
      if (!groups.has(key)) {
        const startDate = parseHevyDate(startRaw) || new Date();
        const endDate = parseHevyDate(endRaw);
        let durationMin = 45;
        if (endDate && endDate.getTime() > startDate.getTime()) {
          durationMin = Math.max(1, Math.min(600, Math.round((endDate.getTime() - startDate.getTime()) / 60000)));
        }
        groups.set(key, { title, startDate, durationMin, exMap: new Map() });
      }

      const g = groups.get(key);
      const exId = mapHevyExerciseId(exTitle);
      if (!g.exMap.has(exId)) g.exMap.set(exId, []);

      let kg = iKg >= 0 && cols[iKg] !== '' ? Number(cols[iKg]) : 0;
      if (!kg && iLbs >= 0 && cols[iLbs] !== '') kg = Math.round(Number(cols[iLbs]) * 0.453592 * 2) / 2;
      if (Number.isNaN(kg)) kg = 0;

      let reps = iReps >= 0 && cols[iReps] !== '' ? Number(cols[iReps]) : 0;
      if (Number.isNaN(reps)) reps = 0;

      const stType = mapHevySetType(iType >= 0 ? cols[iType] : 'normal');
      g.exMap.get(exId).push([stType, kg, reps]);
    }

    // Build deduplication set from existing workouts
    const existingKeys = new Set();
    getAllParsedSessions().forEach(s => {
      const minute = Math.floor(new Date(s.row.performed_at).getTime() / 60000);
      existingKeys.add(`${s.title.trim().toLowerCase()}__${minute}`);
    });

    const toInsert = [];
    let skipped = 0;
    groups.forEach(g => {
      const minute = Math.floor(g.startDate.getTime() / 60000);
      const dedupeKey = `${g.title.trim().toLowerCase()}__${minute}`;
      if (existingKeys.has(dedupeKey)) {
        skipped++;
        return;
      }
      let totalVol = 0;
      let totalSets = 0;
      const exArr = [];
      g.exMap.forEach((sets, id) => {
        sets.forEach(st => {
          totalVol += (Number(st[1]) || 0) * (Number(st[2]) || 0);
          totalSets++;
        });
        exArr.push({ id, s: sets });
      });
      toInsert.push({
        user_id: user.id,
        activity_type: 'gym',
        duration_minutes: g.durationMin,
        performed_at: g.startDate.toISOString(),
        notes: JSON.stringify({
          v: 1,
          t: g.title,
          vol: Math.round(totalVol),
          sc: totalSets,
          prs: [],
          ex: exArr
        })
      });
    });

    if (!toInsert.length) {
      say(lang === 'en' ? `No new workouts (${skipped} already imported).` : `Tidak ada sesi baru (${skipped} sudah ada).`);
      return;
    }

    // Insert in batches of 25
    const inserted = [];
    for (let i = 0; i < toInsert.length; i += 25) {
      const chunk = toInsert.slice(i, i + 25);
      const { data, error } = await supabaseClient.from('workout_logs')
        .insert(chunk)
        .select('id,activity_type,duration_minutes,notes,performed_at');
      if (error) throw error;
      if (data) inserted.push(...data);
    }

    await loadWorkouts();
    render();
    say(lang === 'en'
      ? `Imported ${inserted.length} Hevy sessions (${skipped} skipped).`
      : `Berhasil import ${inserted.length} sesi Hevy (${skipped} dilewati).`);
  } catch (err) {
    say(lang === 'en' ? `Import failed: ${err.message}` : `Import gagal: ${err.message}`);
  } finally {
    btn.disabled = false;
    document.querySelector('#hevyFileInput').value = '';
  }
}

document.querySelector('#importHevyBtn').onclick = () => document.querySelector('#hevyFileInput').click();
document.querySelector('#hevyFileInput').onchange = event => {
  const file = event.target.files?.[0];
  if (file) void importHevyCSV(file);
};

// ==========================================
// STRAVA CSV IMPORT (activities.csv)
// ==========================================
function mapStravaType(rawType) {
  const low = (rawType || '').toLowerCase();
  if (low.includes('run') || low.includes('walk') || low.includes('hike')) return { category: 'run', exId: 'treadmill_run' };
  if (low.includes('ride') || low.includes('cycl') || low.includes('bike')) return { category: 'cardio', exId: 'cycling' };
  if (low.includes('row')) return { category: 'cardio', exId: 'rowing_machine' };
  if (low.includes('jump') || low.includes('rope')) return { category: 'cardio', exId: 'jump_rope' };
  if (low.includes('weight') || low.includes('strength')) return { category: 'gym', exId: 'push_up' };
  if (low.includes('swim') || low.includes('soccer') || low.includes('badminton') || low.includes('basket') || low.includes('futsal') || low.includes('tennis')) {
    return { category: 'sport', exId: 'treadmill_run' };
  }
  return { category: 'cardio', exId: 'treadmill_run' };
}

async function importStravaCSV(file) {
  if (!user || !profile) {
    say(lang === 'en' ? 'Sign in first to import Strava.' : 'Masuk akun dulu untuk import Strava.');
    accountMode('login');
    accountOverlay.classList.add('open');
    return;
  }

  const btn = document.querySelector('#importStravaBtn');
  btn.disabled = true;
  try {
    const text = await file.text();
    const rows = parseCSV(text);
    if (rows.length < 2) {
      say(lang === 'en' ? 'CSV file is empty.' : 'File CSV kosong.');
      return;
    }

    const headers = rows[0].map(h => h.trim().toLowerCase());
    const idx = name => headers.indexOf(name);
    const iDate = idx('activity date');
    const iName = idx('activity name');
    const iType = idx('activity type');
    const iMoving = idx('moving time');
    const iElapsed = idx('elapsed time');
    const iDist = idx('distance');

    if (iDate < 0 || iType < 0) {
      say(lang === 'en' ? 'Not a valid Strava activities.csv.' : 'Format bukan activities.csv dari Strava.');
      return;
    }

    const existingKeys = new Set();
    getAllParsedSessions().forEach(s => {
      const minute = Math.floor(new Date(s.row.performed_at).getTime() / 60000);
      existingKeys.add(`${s.title.trim().toLowerCase()}__${minute}`);
    });

    const toInsert = [];
    let skipped = 0;
    for (let r = 1; r < rows.length; r++) {
      const cols = rows[r];
      const dateRaw = (cols[iDate] || '').trim();
      const actType = (cols[iType] || '').trim();
      const nameRaw = (iName >= 0 ? cols[iName] : '')?.trim() || actType || 'Strava Cardio';
      const dt = parseHevyDate(dateRaw);
      if (!dt || !actType) continue;

      const sec = Number((iMoving >= 0 && cols[iMoving]) || (iElapsed >= 0 && cols[iElapsed]) || 0);
      const durationMin = Math.max(1, Math.min(600, Math.round((Number.isNaN(sec) || sec <= 0 ? 1800 : sec) / 60)));

      // Strava distance in activities.csv is usually km (string like "5.23") or meters
      let distKm = iDist >= 0 && cols[iDist] ? parseFloat(String(cols[iDist]).replace(',', '.')) : 0;
      if (Number.isNaN(distKm)) distKm = 0;
      if (distKm > 300) distKm = distKm / 1000; // convert meters if exported in meters

      const title = distKm > 0 ? `${nameRaw} (${distKm.toFixed(1)} km)` : nameRaw;
      const minute = Math.floor(dt.getTime() / 60000);
      const dedupeKey = `${title.trim().toLowerCase()}__${minute}`;
      if (existingKeys.has(dedupeKey)) {
        skipped++;
        continue;
      }
      existingKeys.add(dedupeKey);

      const mapped = mapStravaType(actType);
      toInsert.push({
        user_id: user.id,
        activity_type: mapped.category,
        duration_minutes: durationMin,
        performed_at: dt.toISOString(),
        notes: JSON.stringify({
          v: 1,
          t: title,
          vol: 0,
          sc: 1,
          prs: [],
          ex: [{ id: mapped.exId, s: [['N', Math.round(distKm * 10) / 10, durationMin]] }]
        })
      });
    }

    if (!toInsert.length) {
      say(lang === 'en' ? `No new Strava activities (${skipped} skipped).` : `Tidak ada aktivitas Strava baru (${skipped} dilewati).`);
      return;
    }

    const inserted = [];
    for (let i = 0; i < toInsert.length; i += 25) {
      const chunk = toInsert.slice(i, i + 25);
      const { data, error } = await supabaseClient.from('workout_logs')
        .insert(chunk)
        .select('id,activity_type,duration_minutes,notes,performed_at');
      if (error) throw error;
      if (data) inserted.push(...data);
    }

    await loadWorkouts();
    render();
    say(lang === 'en'
      ? `Imported ${inserted.length} Strava activities (${skipped} skipped).`
      : `Berhasil import ${inserted.length} aktivitas Strava (${skipped} dilewati).`);
  } catch (err) {
    say(lang === 'en' ? `Strava import failed: ${err.message}` : `Import Strava gagal: ${err.message}`);
  } finally {
    btn.disabled = false;
    document.querySelector('#stravaFileInput').value = '';
  }
}

document.querySelector('#importStravaBtn').onclick = () => document.querySelector('#stravaFileInput').click();
document.querySelector('#stravaFileInput').onchange = event => {
  const file = event.target.files?.[0];
  if (file) void importStravaCSV(file);
};

// ==========================================
// GUILD / COMMUNITY & LEADERBOARD
// ==========================================
function timeAgo(iso) {
  const diffMin = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (diffMin < 1) return lang === 'en' ? 'just now' : 'baru saja';
  if (diffMin < 60) return lang === 'en' ? `${diffMin}m ago` : `${diffMin}m lalu`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return lang === 'en' ? `${diffHr}h ago` : `${diffHr}j lalu`;
  const diffDay = Math.floor(diffHr / 24);
  return lang === 'en' ? `${diffDay}d ago` : `${diffDay}h lalu`;
}

async function loadGuild() {
  const notice = document.querySelector('#guildNotice');
  if (!user || !profile) {
    notice.hidden = false;
    notice.textContent = lang === 'en'
      ? 'Sign in to view the Guild Leaderboard and Community Feed.'
      : 'Masuk akun untuk melihat Leaderboard Guild dan Aktivitas Komunitas.';
    guildLeaderboard = [];
    guildFeed = [];
    renderGuild();
    return;
  }

  try {
    const [lbRes, feedRes, bossRes] = await Promise.all([
      supabaseClient.rpc('get_leaderboard'),
      supabaseClient.rpc('get_community_feed'),
      supabaseClient.rpc('get_guild_boss')
    ]);
    if (lbRes.error) throw lbRes.error;
    if (feedRes.error) throw feedRes.error;
    guildLeaderboard = lbRes.data || [];
    guildFeed = feedRes.data || [];
    if (!bossRes.error && bossRes.data) guildBoss = bossRes.data;
    guildLoaded = true;
    notice.hidden = true;
  } catch (err) {
    console.warn('Guild RPC not ready:', err?.message);
    notice.hidden = false;
    notice.textContent = lang === 'en'
      ? 'Community SQL is not installed yet. Run supabase-community.sql once in Supabase SQL Editor to enable friends leaderboard & feed.'
      : 'SQL Komunitas belum dijalankan. Jalankan supabase-community.sql sekali di SQL Editor Supabase untuk mengaktifkan leaderboard & feed teman.';
    // Graceful local fallback showing signed-in user
    const weekAgo = Date.now() - 7 * 86400000;
    const myWeek = workouts.filter(w => new Date(w.performed_at).getTime() >= weekAgo);
    guildLeaderboard = [{
      hunter_name: profile.name,
      xp_total: Number(profile.xpTotal) || 320,
      sessions_7d: myWeek.length,
      minutes_7d: myWeek.reduce((s, w) => s + (Number(w.duration_minutes) || 0), 0),
      is_me: true
    }];
    guildFeed = getAllParsedSessions().slice(0, 8).map(s => ({
      hunter_name: profile.name,
      activity_type: s.row.activity_type,
      duration_minutes: s.row.duration_minutes,
      performed_at: s.row.performed_at,
      title: s.title,
      volume_kg: s.volume,
      sets_count: s.setsCount,
      pr_count: s.prs.length,
      is_me: true
    }));
  }
  renderGuild();
}

function renderBoss() {
  const weekIdx = Math.floor(Date.now() / (7 * 86400000)) % WEEKLY_BOSSES.length;
  const boss = WEEKLY_BOSSES[weekIdx];
  const dmg = Number(guildBoss?.total_damage) || 0;
  const remaining = Math.max(0, boss.hp - dmg);
  const pct = Math.max(0, Math.min(100, Math.round((remaining / boss.hp) * 100)));
  const cleared = remaining === 0;

  document.querySelector('#bossCard').classList.toggle('cleared', cleared);
  document.querySelector('#bossName').textContent = boss.name;
  document.querySelector('#bossHpPct').textContent = cleared ? 'DEFEATED ✓' : `${pct}% HP`;
  document.querySelector('#bossHpFill').style.width = `${cleared ? 100 : pct}%`;
  document.querySelector('#bossDmgText').textContent = `${formatKg(dmg)} / ${formatKg(boss.hp)} DMG (kg)`;
  document.querySelector('#bossStatusText').textContent = cleared
    ? (lang === 'en' ? 'RAID CLEARED' : 'RAID SELESAI')
    : `${Number(guildBoss?.total_sessions) || 0} ${lang === 'en' ? 'guild sessions (7d)' : 'sesi guild (7h)'}`;

  const contrib = document.querySelector('#bossContributors');
  contrib.replaceChildren();
  const list = Array.isArray(guildBoss?.contributors) ? guildBoss.contributors : [];
  list.forEach(c => {
    const chip = document.createElement('span');
    chip.className = 'chip';
    chip.textContent = `⚔ ${c.hunter_name}: ${formatKg(c.damage)}`;
    contrib.append(chip);
  });
}

function renderGuild() {
  renderBoss();
  const lbWrap = document.querySelector('#leaderboardList');
  const feedWrap = document.querySelector('#communityFeedList');
  if (!lbWrap || !feedWrap) return;

  const sorted = [...guildLeaderboard].sort((a, b) => {
    if (guildSort === '7d') {
      const diff = (Number(b.sessions_7d) || 0) - (Number(a.sessions_7d) || 0);
      if (diff !== 0) return diff;
    }
    return (Number(b.xp_total) || 0) - (Number(a.xp_total) || 0);
  });

  const myIndex = sorted.findIndex(r => r.is_me);
  document.querySelector('#guildMyPos').textContent = myIndex >= 0 ? `#${myIndex + 1}` : '#—';
  document.querySelector('#guildCount').textContent = sorted.length;
  document.querySelector('#guildSessions7d').textContent = sorted.reduce((sum, r) => sum + (Number(r.sessions_7d) || 0), 0);

  lbWrap.replaceChildren();
  if (!sorted.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = lang === 'en' ? 'No hunters ranked yet.' : 'Belum ada hunter di peringkat.';
    lbWrap.append(empty);
  } else {
    sorted.forEach((h, i) => {
      const row = document.createElement('div');
      row.className = `lb-row${h.is_me ? ' me' : ''}`;

      const pos = document.createElement('div');
      pos.className = `lb-pos${i === 0 ? ' top-1' : i === 1 ? ' top-2' : i === 2 ? ' top-3' : ''}`;
      pos.textContent = i === 0 ? '👑' : `#${i + 1}`;

      const info = rankInfo(Number(h.xp_total) || 320);
      const mid = document.createElement('div');
      mid.className = 'lb-info';
      const b = document.createElement('b');
      const badge = document.createElement('span');
      badge.className = `rank-q-badge rank-${info.rank}`;
      badge.textContent = info.rank;
      b.append(badge, document.createTextNode(h.hunter_name + (h.is_me ? (lang === 'en' ? ' (You)' : ' (Kamu)') : '')));
      const sm = document.createElement('small');
      sm.textContent = `LV ${info.level} · ${info.title}`;
      mid.append(b, sm);

      const score = document.createElement('div');
      score.className = 'lb-score';
      if (guildSort === '7d') {
        score.innerHTML = `${Number(h.sessions_7d) || 0} ${lang === 'en' ? 'sess' : 'sesi'}<small>${Number(h.minutes_7d) || 0} min</small>`;
      } else {
        score.innerHTML = `${formatKg(h.xp_total)} XP<small>${Number(h.sessions_7d) || 0} ${lang === 'en' ? 'this wk' : 'minggu ini'}</small>`;
      }

      row.append(pos, mid, score);
      row.onclick = () => void openHunterProfile(h.hunter_name);
      lbWrap.append(row);
    });
  }

  feedWrap.replaceChildren();
  if (!guildFeed.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = lang === 'en' ? 'No community activity yet.' : 'Belum ada aktivitas komunitas.';
    feedWrap.append(empty);
  } else {
    guildFeed.forEach(item => {
      const card = document.createElement('article');
      card.className = `feed-card${item.is_me ? ' me' : ''}`;

      const head = document.createElement('div');
      head.className = 'feed-head';
      const left = document.createElement('div');
      const name = document.createElement('b');
      name.textContent = item.hunter_name;
      const ago = document.createElement('small');
      ago.textContent = timeAgo(item.performed_at);
      left.append(name, ago);
      head.append(left);

      if (Number(item.pr_count) > 0) {
        const pr = document.createElement('span');
        pr.className = 'chip pr';
        pr.textContent = `★ ${item.pr_count} PR`;
        head.append(pr);
      }

      const title = document.createElement('h4');
      title.className = 'feed-title';
      title.textContent = item.title || activityName(item.activity_type);

      const metrics = document.createElement('div');
      metrics.className = 'feed-metrics';
      const parts = [`◷ ${item.duration_minutes}m`];
      if (Number(item.volume_kg) > 0) parts.push(`⚖ ${formatKg(item.volume_kg)} kg`);
      if (Number(item.sets_count) > 0) parts.push(`▤ ${item.sets_count} sets`);
      parts.forEach(p => {
        const s = document.createElement('span');
        s.textContent = p;
        metrics.append(s);
      });

      card.append(head, title, metrics);

      if (item.workout_id) {
        const reactRow = document.createElement('div');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `react-btn${item.reacted_by_me ? ' active' : ''}`;
        const count = Number(item.reaction_count) || 0;
        btn.textContent = `⚡ ${lang === 'en' ? 'Respect' : 'Respect'}${count ? ` · ${count}` : ''}`;
        btn.onclick = async () => {
          btn.disabled = true;
          try {
            const { data, error } = await supabaseClient.rpc('toggle_reaction', { p_workout_id: item.workout_id });
            if (error) throw error;
            item.reacted_by_me = !!data.reacted;
            item.reaction_count = Number(data.count) || 0;
            btn.classList.toggle('active', item.reacted_by_me);
            btn.textContent = `⚡ Respect${item.reaction_count ? ` · ${item.reaction_count}` : ''}`;
          } catch (err) {
            say(err.message);
          } finally {
            btn.disabled = false;
          }
        };
        reactRow.append(btn);
        card.append(reactRow);
      }

      feedWrap.append(card);
    });
  }
}

async function openHunterProfile(hunterName) {
  const overlay = document.querySelector('#hunterModalOverlay');
  const body = document.querySelector('#hpCardBody');
  document.querySelector('#hpName').textContent = hunterName;
  body.innerHTML = `<p style="color:var(--muted);font-size:12px">${lang === 'en' ? 'Loading hunter dossier...' : 'Memuat profil hunter...'}</p>`;
  overlay.classList.add('open');

  try {
    const { data, error } = await supabaseClient.rpc('get_hunter_public_profile', { p_hunter_name: hunterName });
    if (error) throw error;
    if (!data) throw new Error('Hunter not found');
    const info = rankInfo(Number(data.xp_total) || 320);
    body.innerHTML = `
      <div class="clear-stats" style="margin-top:8px">
        <div class="clear-stat"><small>RANK</small><b>${info.rank}-RANK</b></div>
        <div class="clear-stat"><small>LEVEL</small><b>LV ${info.level}</b></div>
        <div class="clear-stat"><small>XP</small><b>${formatKg(data.xp_total)}</b></div>
        <div class="clear-stat"><small>${lang === 'en' ? 'SESSIONS' : 'SESI'}</small><b>${data.total_sessions}</b></div>
        <div class="clear-stat"><small>${lang === 'en' ? 'TOTAL VOL' : 'TOTAL VOL'}</small><b>${formatKg(data.total_volume)} kg</b></div>
        <div class="clear-stat xp"><small>PRs</small><b>${data.total_prs}</b></div>
      </div>
      <p style="font:10px 'DM Mono',monospace;color:var(--muted);text-align:center;margin:0">${info.title} · ${data.sessions_7d} ${lang === 'en' ? 'sessions in last 7 days' : 'sesi 7 hari terakhir'}</p>
    `;
  } catch (err) {
    body.innerHTML = `<p style="color:var(--orange);font-size:12px">${err.message}</p>`;
  }
}

// ==========================================
// PLATE CALCULATOR
// ==========================================
function renderPlateCalculator() {
  const target = Number(document.querySelector('#plateTargetInput').value) || 0;
  const bar = Number(document.querySelector('#plateBarSelect').value) || 20;
  const visual = document.querySelector('#plateVisual');
  const summary = document.querySelector('#plateSummary');
  visual.replaceChildren();

  if (target < bar) {
    summary.textContent = lang === 'en' ? 'Target must be >= bar weight.' : 'Target harus >= berat bar.';
    return;
  }

  let perSide = (target - bar) / 2;
  const plates = [20, 15, 10, 5, 2.5, 1.25];
  const chosen = [];
  plates.forEach(p => {
    while (perSide >= p - 0.001) {
      chosen.push(p);
      perSide -= p;
    }
  });

  const sleeve = document.createElement('div');
  sleeve.className = 'bar-sleeve';
  visual.append(sleeve);

  if (!chosen.length) {
    summary.textContent = lang === 'en' ? `Empty bar (${bar} kg)` : `Bar kosong (${bar} kg)`;
    return;
  }

  chosen.forEach(p => {
    const el = document.createElement('div');
    el.className = `plate-chip plate-${String(p).replace('.', '-')}`;
    el.textContent = p;
    visual.append(el);
  });

  const counts = {};
  chosen.forEach(p => { counts[p] = (counts[p] || 0) + 1; });
  const parts = Object.entries(counts).map(([p, c]) => `${c}×${p}kg`).join(' + ');
  summary.textContent = `${lang === 'en' ? 'Per side' : 'Per sisi'}: ${parts}` + (perSide > 0.1 ? ` (rem ${perSide.toFixed(1)}kg)` : '');
}

// ==========================================
// SHARE CARD PNG GENERATOR (WA / IG STORY)
// ==========================================
async function shareWorkoutCard(summary) {
  if (!summary) return;
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1080;
  const ctx = canvas.getContext('2d');

  // Background gradient
  const bg = ctx.createLinearGradient(0, 0, 1080, 1080);
  bg.addColorStop(0, '#090f20');
  bg.addColorStop(0.55, '#0f162c');
  bg.addColorStop(1, '#1a1133');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1080, 1080);

  // Subtle glow circles
  const g1 = ctx.createRadialGradient(880, 180, 20, 880, 180, 420);
  g1.addColorStop(0, 'rgba(109, 240, 255, 0.24)');
  g1.addColorStop(1, 'rgba(109, 240, 255, 0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, 1080, 1080);

  // Frame border
  ctx.strokeStyle = 'rgba(109, 240, 255, 0.55)';
  ctx.lineWidth = 4;
  ctx.strokeRect(48, 48, 984, 984);

  ctx.fillStyle = '#6df0ff';
  ctx.font = 'bold 28px monospace';
  ctx.fillText('FEIG // HUNTER SYSTEM', 96, 130);

  ctx.fillStyle = '#a78bfa';
  ctx.font = 'bold 24px monospace';
  ctx.fillText('// DUNGEON CLEARED', 96, 220);

  ctx.fillStyle = '#eef4ff';
  ctx.font = 'bold 62px sans-serif';
  ctx.fillText((summary.title || 'Workout').slice(0, 24), 96, 305);

  ctx.fillStyle = '#b9c8e0';
  ctx.font = 'bold 34px monospace';
  ctx.fillText(`${summary.hunterName}  ·  ${summary.rank}-RANK`, 96, 370);

  // Stat boxes
  const stats = [
    ['DURATION', `${summary.durationMin} min`],
    ['VOLUME', `${formatKg(summary.volume)} kg`],
    ['SETS', String(summary.sets || 0)],
    ['XP EARNED', summary.xpEarned ? `+${summary.xpEarned} XP` : 'SYNCED']
  ];
  stats.forEach(([lbl, val], i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = 96 + col * 460;
    const y = 450 + row * 190;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.fillRect(x, y, 428, 154);
    ctx.strokeStyle = 'rgba(109, 240, 255, 0.25)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, 428, 154);
    ctx.fillStyle = '#8292ae';
    ctx.font = '22px monospace';
    ctx.fillText(lbl, x + 32, y + 52);
    ctx.fillStyle = i === 3 ? '#a9ff7a' : '#6df0ff';
    ctx.font = 'bold 54px sans-serif';
    ctx.fillText(val, x + 32, y + 118);
  });

  if (summary.prs && summary.prs.length) {
    ctx.fillStyle = '#a9ff7a';
    ctx.font = 'bold 28px monospace';
    ctx.fillText(`★ NEW PR: ${summary.prs.slice(0, 2).join(', ')}`.slice(0, 44), 96, 890);
  }

  ctx.fillStyle = '#63728c';
  ctx.font = '24px monospace';
  ctx.fillText('feig.my.id', 96, 975);

  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return;
  const file = new File([blob], 'feig-workout.png', { type: 'image/png' });

  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: summary.title, text: `Cleared ${summary.title} on feig.my.id!` });
      return;
    } catch {}
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'feig-workout.png';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  say(lang === 'en' ? 'Share card downloaded!' : 'Kartu latihan diunduh!');
}

document.querySelector('#openPlateCalcBtn').onclick = () => {
  renderPlateCalculator();
  document.querySelector('#plateOverlay').classList.add('open');
};
document.querySelector('#closePlateBtn').onclick = () => document.querySelector('#plateOverlay').classList.remove('open');
document.querySelector('#plateTargetInput').oninput = renderPlateCalculator;
document.querySelector('#plateBarSelect').onchange = renderPlateCalculator;
document.querySelector('#closeHunterModalBtn').onclick = () => document.querySelector('#hunterModalOverlay').classList.remove('open');
document.querySelector('#clearShareBtn').onclick = () => void shareWorkoutCard(lastClearSummary);
document.querySelector('#detailShareBtn').onclick = () => {
  if (!currentDetailSession) return;
  const info = rankInfo(Number(profile?.xpTotal) || 320);
  void shareWorkoutCard({
    hunterName: profile?.name || 'Hunter',
    rank: info.rank,
    title: currentDetailSession.title,
    durationMin: currentDetailSession.row.duration_minutes,
    volume: currentDetailSession.volume,
    sets: currentDetailSession.setsCount,
    xpEarned: 0,
    prs: currentDetailSession.prs
  });
};
document.querySelector('#detailDeleteBtn').onclick = async () => {
  if (!currentDetailSession || !user) return;
  if (!confirm(lang === 'en' ? 'Delete this workout permanently?' : 'Hapus sesi latihan ini secara permanen?')) return;
  const id = currentDetailSession.row.id;
  try {
    const { error } = await supabaseClient.from('workout_logs').delete().eq('id', id);
    if (error) throw error;
    workouts = workouts.filter(w => w.id !== id);
    document.querySelector('#detailOverlay').classList.remove('open');
    render();
    say(lang === 'en' ? 'Workout deleted.' : 'Sesi latihan dihapus.');
  } catch (err) {
    say(lang === 'en' ? `Delete failed: ${err.message}` : `Gagal hapus: ${err.message}`);
  }
};
['plateOverlay', 'hunterModalOverlay'].forEach(id => {
  const el = document.querySelector(`#${id}`);
  el.addEventListener('click', e => { if (e.target === el) el.classList.remove('open'); });
});

document.querySelector('#refreshGuildBtn').onclick = () => {
  void loadGuild();
  say(lang === 'en' ? 'Guild refreshed.' : 'Guild diperbarui.');
};
document.querySelector('#lbSortXp').onclick = () => {
  guildSort = 'xp';
  document.querySelector('#lbSortXp').classList.add('active');
  document.querySelector('#lbSort7d').classList.remove('active');
  renderGuild();
};
document.querySelector('#lbSort7d').onclick = () => {
  guildSort = '7d';
  document.querySelector('#lbSort7d').classList.add('active');
  document.querySelector('#lbSortXp').classList.remove('active');
  renderGuild();
};

// ==========================================
// SUPABASE AUTH & PROFILE SYNC
// ==========================================
function accountMessage(en, id = en) {
  document.querySelector('#accountMessage').textContent = lang === 'en' ? en : id;
}

function oldLocalProfile(name) {
  try {
    const profiles = JSON.parse(localStorage.getItem(localProfileKey) || '{}');
    return Object.values(profiles).find(item => item.name?.trim().toLocaleLowerCase() === name.trim().toLocaleLowerCase()) || null;
  } catch {
    return null;
  }
}

async function loadProfile(authUser) {
  user = authUser;
  workouts = [];
  loadRoutines();
  const result = await supabaseClient.from('hunter_profiles').select('hunter_name,xp_total,completed,quest_date').eq('user_id', user.id).maybeSingle();
  if (result.error) throw result.error;
  if (result.data) {
    profile = { name: result.data.hunter_name, xpTotal: result.data.xp_total, completed: result.data.completed || [], questDate: result.data.quest_date };
  } else {
    const metadataName = user.user_metadata?.hunter_name || user.email?.split('@')[0] || 'Hunter';
    const previous = oldLocalProfile(metadataName);
    profile = {
      name: metadataName,
      xpTotal: previous?.xpTotal || 320,
      completed: previous?.completed || [],
      questDate: previous?.questDate || todayJakarta()
    };
    if (!await saveProfile()) throw new Error('Profile table is not ready yet.');
  }
  await loadWorkouts();
  render();
}

async function loadWorkouts() {
  const { data, error } = await supabaseClient.from('workout_logs')
    .select('id,activity_type,duration_minutes,notes,performed_at')
    .order('performed_at', { ascending: false })
    .limit(120);
  if (error) throw error;
  workouts = data || [];
}

async function saveProfile() {
  if (!user || !profile) return false;
  const { error } = await supabaseClient.from('hunter_profiles').upsert({
    user_id: user.id,
    hunter_name: profile.name,
    xp_total: profile.xpTotal,
    completed: profile.completed,
    quest_date: profile.questDate,
    updated_at: new Date().toISOString()
  }, { onConflict: 'user_id' });
  if (error) {
    console.error('Could not save hunter progress:', error.message);
    return false;
  }
  return true;
}

function accountMode(mode) {
  const registering = mode === 'register';
  const viewingProfile = mode === 'profile';
  document.querySelector('#registerForm').hidden = !registering;
  document.querySelector('#loginForm').hidden = registering || viewingProfile;
  document.querySelector('.account-tabs').hidden = viewingProfile;
  document.querySelector('#registerTab').classList.toggle('selected', registering);
  document.querySelector('#loginTab').classList.toggle('selected', !registering);
  document.querySelector('#accountHeading').textContent = lang === 'en'
    ? (viewingProfile ? 'Your hunter profile' : registering ? 'Create your hunter profile' : 'Sign in to your profile')
    : (viewingProfile ? 'Profil hunter kamu' : registering ? 'Buat profil hunter' : 'Masuk ke profil');
  document.querySelector('#accountMessage').textContent = '';
}

// ==========================================
// EVENT WIRING
// ==========================================
document.querySelectorAll('[data-tab]').forEach(btn => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
document.querySelector('#languageToggle').onclick = () => setLanguage(lang === 'en' ? 'id' : 'en');
document.querySelector('#homeStartWorkout').onclick = () => switchTab('workout');
document.querySelector('#startEmptyWorkout').onclick = () => startWorkoutFromRoutine(null);
document.querySelector('#newRoutineBtn').onclick = () => openRoutineModal(null);
document.querySelector('#closeRoutineBtn').onclick = () => document.querySelector('#routineOverlay').classList.remove('open');
document.querySelector('#routineAddExBtn').onclick = () => openPicker('routine');
document.querySelector('#saveRoutineBtn').onclick = () => {
  const name = document.querySelector('#routineNameInput').value.trim();
  if (!name) {
    say(lang === 'en' ? 'Enter a routine name.' : 'Isi nama rutinitas.');
    return;
  }
  if (!routineDraft.length) {
    say(lang === 'en' ? 'Add at least 1 exercise.' : 'Tambahkan minimal 1 gerakan.');
    return;
  }
  const rank = document.querySelector('#routineRankInput').value;
  if (editingRoutineId) {
    const idx = routines.findIndex(r => r.id === editingRoutineId);
    if (idx >= 0) routines[idx] = { ...routines[idx], name, rank, exercises: routineDraft };
  } else {
    routines.unshift({ id: `rt_${Date.now()}`, name, rank, category: 'gym', exercises: routineDraft });
  }
  saveRoutines();
  renderRoutines();
  document.querySelector('#routineOverlay').classList.remove('open');
  say(lang === 'en' ? 'Routine saved.' : 'Rutinitas tersimpan.');
};

document.querySelector('#minimizeLoggerBtn').onclick = minimizeLogger;
document.querySelector('#resumePill').onclick = openLogger;
document.querySelector('#addExerciseBtn').onclick = () => openPicker('logger');
document.querySelector('#closePickerBtn').onclick = () => document.querySelector('#pickerOverlay').classList.remove('open');
document.querySelector('#pickerSearch').oninput = renderPicker;
document.querySelector('#finishWorkoutBtn').onclick = finishWorkout;
document.querySelector('#discardWorkoutBtn').onclick = () => {
  if (!confirm(lang === 'en' ? 'Discard this workout?' : 'Batalkan sesi latihan ini?')) return;
  activeSession = null;
  stopRestTimer();
  clearInterval(sessionTimerId);
  sessionTimerId = null;
  document.querySelector('#loggerOverlay').classList.remove('open');
  document.querySelector('#resumePill').hidden = true;
};

document.querySelector('#restMinusBtn').onclick = () => { restRemaining = Math.max(5, restRemaining - 15); updateRestDisplay(); };
document.querySelector('#restPlusBtn').onclick = () => { restRemaining += 15; restTotal = Math.max(restTotal, restRemaining); updateRestDisplay(); };
document.querySelector('#restSkipBtn').onclick = stopRestTimer;

document.querySelector('#closeDetailBtn').onclick = () => document.querySelector('#detailOverlay').classList.remove('open');
document.querySelector('#closeClearBtn').onclick = () => document.querySelector('#clearOverlay').classList.remove('open');
document.querySelector('#progressExerciseSelect').onchange = e => renderExerciseTrend(e.target.value);

document.querySelector('#accountButton').onclick = () => {
  accountMode(profile ? 'profile' : 'register');
  accountOverlay.classList.add('open');
};
document.querySelector('#closeAccountBtn').onclick = () => accountOverlay.classList.remove('open');
document.querySelector('#registerTab').onclick = () => accountMode('register');
document.querySelector('#loginTab').onclick = () => accountMode('login');
document.querySelector('#logoutButton').onclick = async () => {
  const { error } = await supabaseClient.auth.signOut();
  if (error) { accountMessage(error.message); return; }
  user = null;
  profile = null;
  workouts = [];
  loadRoutines();
  render();
  accountMode('login');
  accountOverlay.classList.add('open');
};

accountOverlay.addEventListener('click', e => { if (e.target === accountOverlay && profile) accountOverlay.classList.remove('open'); });
['pickerOverlay', 'routineOverlay', 'detailOverlay', 'clearOverlay'].forEach(id => {
  const el = document.querySelector(`#${id}`);
  el.addEventListener('click', e => { if (e.target === el) el.classList.remove('open'); });
});

document.querySelector('#registerForm').addEventListener('submit', async event => {
  event.preventDefault();
  const name = document.querySelector('#registerName').value.trim();
  const email = document.querySelector('#registerEmail').value.trim();
  const password = document.querySelector('#registerPassword').value;
  const button = document.querySelector('#registerForm button[type="submit"]');
  button.disabled = true;
  try {
    const { data, error } = await supabaseClient.auth.signUp({
      email, password, options: { data: { hunter_name: name }, emailRedirectTo: window.location.origin }
    });
    if (error) throw error;
    if (data.session && data.user) {
      user = data.user;
      loadRoutines();
      const previous = oldLocalProfile(name);
      profile = { name, xpTotal: previous?.xpTotal || 320, completed: previous?.completed || [], questDate: previous?.questDate || todayJakarta() };
      await saveProfile();
      accountOverlay.classList.remove('open');
      render();
      say(lang === 'en' ? 'Hunter account created.' : 'Akun hunter dibuat.');
    } else {
      accountMode('login');
      accountMessage('Check your email to confirm the account, then sign in here.', 'Cek email untuk konfirmasi akun, lalu masuk dari sini.');
      document.querySelector('#loginEmail').value = email;
    }
  } catch (error) {
    accountMessage(error.message || 'Could not create account.');
  } finally {
    button.disabled = false;
  }
});

document.querySelector('#loginForm').addEventListener('submit', async event => {
  event.preventDefault();
  const email = document.querySelector('#loginEmail').value.trim();
  const password = document.querySelector('#loginPassword').value;
  const button = document.querySelector('#loginForm button[type="submit"]');
  button.disabled = true;
  try {
    const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) throw error;
    await loadProfile(data.user);
    document.querySelector('#loginForm').reset();
    accountOverlay.classList.remove('open');
    say(lang === 'en' ? `Welcome back, ${profile.name}.` : `Selamat datang kembali, ${profile.name}.`);
  } catch (error) {
    accountMessage(error.message || 'Could not sign in.');
  } finally {
    button.disabled = false;
  }
});

document.querySelector('#resendConfirmation').addEventListener('click', async () => {
  const email = document.querySelector('#loginEmail').value.trim();
  if (!email) { accountMessage('Enter your email first.', 'Isi email dulu.'); return; }
  const { error } = await supabaseClient.auth.resend({ type: 'signup', email, options: { emailRedirectTo: window.location.origin } });
  if (error) accountMessage(error.message);
  else accountMessage('Confirmation email sent.', 'Email konfirmasi dikirim.');
});

function tick() {
  document.querySelector('#clock').textContent = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
  }).format(new Date()) + ' WIB';
}
tick();
setInterval(tick, 1000);

async function start() {
  loadRoutines();
  setLanguage(lang);
  accountMode('register');
  const { data, error } = await supabaseClient.auth.getSession();
  if (error) {
    accountMessage(error.message);
  } else if (data.session?.user) {
    try {
      await loadProfile(data.session.user);
      accountOverlay.classList.remove('open');
    } catch (err) {
      console.error('Could not load profile:', err.message);
      accountMessage('Could not load your online data. Please sign in again.', 'Data online belum bisa dimuat. Silakan masuk ulang.');
      accountMode('login');
      accountOverlay.classList.add('open');
    }
  } else {
    accountOverlay.classList.add('open');
  }
}

void start();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(err => console.warn('SW not installed:', err)));
}
