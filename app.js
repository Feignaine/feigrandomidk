const SUPABASE_URL = 'https://wmpeiiauqbnqtswqdqlk.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_KCJlw-8yqBvwtgtZHPUmLg_TJlJ-UMC';
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

const checks = [...document.querySelectorAll('.check')];
const toast = document.querySelector('#toast');
const accountOverlay = document.querySelector('#accountOverlay');
const localProfileKey = 'feigProfilesV1';
let user = null;
let profile = null;
let workouts = [];
let lang = localStorage.getItem('feigLang') || 'en';

const copy = [
  ['.hero .eyebrow','// Welcome back, hunter','// Selamat datang kembali, hunter'],['.hero h1','Rise.<br>Become stronger.','Bangkit.<br>Jadi lebih kuat.'],['.hero p','The gate is open. Clear daily quests, earn XP, and find out <b>how far you can level up.</b>','Gerbang sudah terbuka. Selesaikan misi harian, kumpulkan XP, dan temukan <b>seberapa jauh kamu bisa naik level.</b>'],['#openDungeon','↗ &nbsp; ENTER DUNGEON','↗ &nbsp; MASUK DUNGEON'],['#scrollQuest','VIEW QUESTS ↓','LIHAT MISI ↓'],['.section-head h2','Hunter Status','Status Hunter'],['.stat:nth-child(1) small','Rookie hunter','Hunter pemula'],['.stat:nth-child(2) small','+2 this week','+2 minggu ini'],['.stat:nth-child(3) small','Movement speed','Kecepatan gerak'],['.stat:nth-child(4) small','Your highest stat','Stat tertinggimu'],['#quests h2','Daily Quests','Misi Harian'],['.quest:nth-child(1) b','Wake up before 7 AM','Bangun sebelum jam 7'],['.quest:nth-child(1) small','Discipline is your first skill.','Disiplin adalah skill pertama.'],['.quest:nth-child(2) b','Move your body for 20 minutes','Gerakkan badan 20 menit'],['.quest:nth-child(2) small','Physical training // stat: STR','Latihan fisik // stat: STR'],['.quest:nth-child(3) b','Read or study for 15 minutes','Baca atau belajar 15 menit'],['.quest:nth-child(3) small','Sharpen your focus // stat: INT','Asah fokus // stat: INT'],['.right-col section:first-child h2','Nearby Gates','Gerbang Terdekat'],['.dungeon:nth-child(1) b','Rift: Silent Forest','Rift: Hutan Senyap'],['.dungeon:nth-child(1) small','15 min · solo','Estimasi 15 menit · solo'],['.dungeon:nth-child(2) b','Rift: Mist Tower','Rift: Menara Kabut'],['.dungeon:nth-child(2) small','25 min · party 2+','Estimasi 25 menit · party 2+'],['.dungeon:nth-child(3) b','Rift: Glass Labyrinth','Rift: Labirin Kaca'],['.dungeon:nth-child(3) small','40 min · solo','Estimasi 40 menit · solo'],['.right-col section:last-child .feed','<strong>[SYSTEM]</strong> Hunter status loaded successfully.<time>JUST NOW · FEIG SYSTEM</time>','<strong>[SYSTEM]</strong> Status hunter berhasil dimuat.<time>BARU SAJA · FEIG SYSTEM</time>'],['.footer span:nth-child(2)','BUILT FOR YOUR NEXT LEVEL ✦','DIBUAT UNTUK LEVEL BERIKUTNYA ✦'],['#overlay h3','Ready to enter the dungeon?','Siap masuk dungeon?'],['#overlay p','The Silent Forest Rift awaits. Clear a quest to warm up, then go for it!','Rift Hutan Senyap menunggu. Selesaikan satu misi dulu untuk pemanasan, lalu gas!'],['#goQuest','CHECK DAILY QUESTS','CEK MISI HARIAN'],['#closeModal','MAYBE LATER','NANTI DULU']
];

function todayJakarta() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function say(message) {
  toast.textContent = message;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2600);
}

function accountMessage(en, id = en) {
  document.querySelector('#accountMessage').textContent = lang === 'en' ? en : id;
}

function setLanguage(next) {
  lang = next;
  localStorage.setItem('feigLang', lang);
  document.documentElement.lang = lang;
  copy.forEach(([selector, en, id]) => {
    const element = document.querySelector(selector);
    if (element) element.innerHTML = lang === 'en' ? en : id;
  });
  document.querySelectorAll('[data-en]').forEach(element => { element.innerHTML = lang === 'en' ? element.dataset.en : element.dataset.id; });
  document.querySelector('#languageToggle').textContent = lang === 'en' ? 'EN / ID' : 'ID / EN';
  document.querySelector('#registerName').placeholder = lang === 'en' ? 'Hunter name' : 'Nama hunter';
  document.querySelector('#registerEmail').placeholder = lang === 'en' ? 'Email address' : 'Alamat email';
  document.querySelector('#registerPassword').placeholder = lang === 'en' ? 'Password (8+ characters)' : 'Kata sandi (min. 8 karakter)';
  document.querySelector('#loginEmail').placeholder = lang === 'en' ? 'Email address' : 'Alamat email';
  document.querySelector('#loginPassword').placeholder = lang === 'en' ? 'Password' : 'Kata sandi';
  document.querySelectorAll('[data-en-placeholder]').forEach(element => {
    element.placeholder = lang === 'en' ? element.dataset.enPlaceholder : element.dataset.idPlaceholder;
  });
  render();
}

function render() {
  if (profile && profile.questDate !== todayJakarta()) {
    profile.questDate = todayJakarta();
    profile.completed = [];
    void saveProfile();
  }
  const completed = profile?.completed || [];
  checks.forEach(check => { check.checked = completed.includes(check.dataset.quest); });
  const done = checks.filter(check => check.checked).length;
  const total = profile ? Number(profile.xpTotal) || 320 : 320;
  const level = 4 + Math.floor(total / 500);
  const rank = level >= 10 ? 'C' : level >= 5 ? 'D' : 'E';
  const progress = total % 500;
  document.querySelector('#questCount').textContent = lang === 'en' ? `${done} / 3 COMPLETE` : `${done} / 3 SELESAI`;
  document.querySelector('#xpLabel').textContent = `${progress} / 500 XP`;
  document.querySelector('.meter i').style.width = `${progress / 5}%`;
  document.querySelector('#level').textContent = String(level).padStart(2, '0');
  document.querySelector('.rank').innerHTML = `${rank}<span style="font-size:23px;color:#a58bff">—</span>`;
  document.querySelector('#accountButton').textContent = profile ? `◉  ${profile.name}` : '◉  ACCOUNT';
  const current = document.querySelector('#accountCurrent');
  current.hidden = !profile;
  current.textContent = profile ? (lang === 'en' ? `Signed in as ${profile.name}` : `Masuk sebagai ${profile.name}`) : '';
  document.querySelector('#logoutButton').hidden = !profile;
  renderWorkouts();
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

function renderWorkouts() {
  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const recentWeek = workouts.filter(item => new Date(item.performed_at).getTime() >= weekAgo);
  document.querySelector('#trainingMinutes').textContent = recentWeek.reduce((sum, item) => sum + Number(item.duration_minutes), 0);
  document.querySelector('#trainingSessions').textContent = recentWeek.length;
  const list = document.querySelector('#workoutList');
  list.replaceChildren();
  document.querySelector('#workoutEmpty').hidden = workouts.length > 0;
  workouts.slice(0, 5).forEach(item => {
    const row = document.createElement('div');
    row.className = 'workout-row';
    const description = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = activityName(item.activity_type);
    const details = document.createElement('small');
    const date = new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(item.performed_at));
    details.textContent = item.notes ? `${date} · ${item.notes}` : date;
    description.append(title, details);
    const duration = document.createElement('span');
    duration.className = 'workout-duration';
    duration.textContent = `${item.duration_minutes} ${lang === 'en' ? 'MIN' : 'MENIT'}`;
    row.append(description, duration);
    list.append(row);
  });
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
    if (!await saveProfile()) throw new Error('Profile table is not ready yet. Run supabase-schema.sql in Supabase SQL Editor.');
  }
  render();
  await loadWorkouts();
}

async function loadWorkouts() {
  const { data, error } = await supabaseClient.from('workout_logs')
    .select('id,activity_type,duration_minutes,notes,performed_at')
    .order('performed_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  workouts = data || [];
  renderWorkouts();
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
    say(lang === 'en' ? 'Progress could not sync. Check your connection.' : 'Progres belum tersinkron. Periksa koneksi internet.');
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
  document.querySelector('#accountHeading').innerHTML = lang === 'en'
    ? (viewingProfile ? 'Your hunter profile' : registering ? 'Create your hunter profile' : 'Sign in to your profile')
    : (viewingProfile ? 'Profil hunter kamu' : registering ? 'Buat profil hunter' : 'Masuk ke profil');
  document.querySelector('#accountMessage').textContent = '';
}

document.querySelector('#registerForm').addEventListener('submit', async event => {
  event.preventDefault();
  const name = document.querySelector('#registerName').value.trim();
  const email = document.querySelector('#registerEmail').value.trim();
  const password = document.querySelector('#registerPassword').value;
  const button = document.querySelector('#registerForm button[type="submit"]');
  button.disabled = true;
  try {
    const { data, error } = await supabaseClient.auth.signUp({
      email,
      password,
      options: { data: { hunter_name: name }, emailRedirectTo: window.location.origin }
    });
    if (error) throw error;
    if (data.session && data.user) {
      user = data.user;
      const previous = oldLocalProfile(name);
      profile = { name, xpTotal: previous?.xpTotal || 320, completed: previous?.completed || [], questDate: previous?.questDate || todayJakarta() };
      if (!await saveProfile()) throw new Error('Profile table is not ready yet. Run supabase-schema.sql in Supabase SQL Editor.');
      accountOverlay.classList.remove('open');
      render();
      say(lang === 'en' ? 'Hunter account created and synced.' : 'Akun hunter dibuat dan tersinkron.');
    } else {
      accountMode('login');
      accountMessage('Check your email to confirm the account, then sign in here.', 'Cek email untuk konfirmasi akun, lalu masuk dari sini.');
      document.querySelector('#loginEmail').value = email;
    }
  } catch (error) {
    accountMessage(error.message || 'Could not create account.', error.message || 'Akun belum bisa dibuat.');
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
    accountMessage(error.message || 'Could not sign in.', error.message || 'Tidak bisa masuk.');
  } finally {
    button.disabled = false;
  }
});

document.querySelector('#resendConfirmation').addEventListener('click', async () => {
  const email = document.querySelector('#loginEmail').value.trim();
  if (!email) {
    accountMessage('Enter your email first.', 'Isi email dulu.');
    return;
  }
  const { error } = await supabaseClient.auth.resend({ type: 'signup', email, options: { emailRedirectTo: window.location.origin } });
  if (error) accountMessage(error.message);
  else accountMessage('Confirmation email sent. Check your inbox and spam folder.', 'Email konfirmasi dikirim. Cek inbox dan folder spam.');
});

document.querySelector('#workoutForm').addEventListener('submit', async event => {
  event.preventDefault();
  if (!user || !profile) {
    accountMode('register');
    accountOverlay.classList.add('open');
    return;
  }
  const button = document.querySelector('#workoutForm button[type="submit"]');
  button.disabled = true;
  const entry = {
    user_id: user.id,
    activity_type: document.querySelector('#workoutType').value,
    duration_minutes: Number(document.querySelector('#workoutDuration').value),
    notes: document.querySelector('#workoutNotes').value.trim() || null
  };
  try {
    const { data, error } = await supabaseClient.from('workout_logs').insert(entry)
      .select('id,activity_type,duration_minutes,notes,performed_at').single();
    if (error) throw error;
    workouts.unshift(data);
    renderWorkouts();
    document.querySelector('#workoutForm').reset();
    document.querySelector('#workoutType').value = 'gym';
    say(lang === 'en' ? 'Workout saved online.' : 'Latihan tersimpan online.');
  } catch (error) {
    say(lang === 'en' ? `Workout not saved: ${error.message}` : `Latihan belum tersimpan: ${error.message}`);
  } finally {
    button.disabled = false;
  }
});

document.querySelector('#accountButton').onclick = () => {
  accountMode(profile ? 'profile' : 'register');
  accountOverlay.classList.add('open');
};
document.querySelector('#registerTab').onclick = () => accountMode('register');
document.querySelector('#loginTab').onclick = () => accountMode('login');
document.querySelector('#logoutButton').onclick = async () => {
  const { error } = await supabaseClient.auth.signOut();
  if (error) {
    accountMessage(error.message);
    return;
  }
  user = null;
  profile = null;
  workouts = [];
  render();
  accountMode('login');
  accountOverlay.classList.add('open');
};

checks.forEach(check => { check.dataset.quest = check.dataset.quest || check.parentElement.querySelector('b').textContent; });
checks.forEach(check => check.addEventListener('change', async () => {
  if (!user || !profile) {
    check.checked = false;
    accountMode('register');
    accountOverlay.classList.add('open');
    return;
  }
  const completed = new Set(profile.completed || []);
  const amount = Number(check.dataset.xp);
  if (check.checked && !completed.has(check.dataset.quest)) {
    completed.add(check.dataset.quest);
    profile.xpTotal += amount;
  } else if (!check.checked && completed.has(check.dataset.quest)) {
    completed.delete(check.dataset.quest);
    profile.xpTotal = Math.max(320, profile.xpTotal - amount);
  }
  profile.completed = [...completed];
  profile.questDate = todayJakarta();
  render();
  await saveProfile();
  say(lang === 'en' ? (check.checked ? `Quest complete! +${amount} XP` : 'Quest unchecked.') : (check.checked ? `Misi selesai! +${amount} XP` : 'Misi dibuka kembali.'));
}));

document.querySelector('#languageToggle').onclick = () => setLanguage(lang === 'en' ? 'id' : 'en');
accountOverlay.addEventListener('click', event => { if (event.target === accountOverlay && profile) accountOverlay.classList.remove('open'); });

function tick() {
  document.querySelector('#clock').textContent = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date()) + ' WIB';
}
tick();
setInterval(tick, 1000);

const overlay = document.querySelector('#overlay');
document.querySelector('#openDungeon').onclick = () => overlay.classList.add('open');
document.querySelector('#closeModal').onclick = () => overlay.classList.remove('open');
document.querySelector('#goQuest').onclick = () => { overlay.classList.remove('open'); document.querySelector('#quests').scrollIntoView({ behavior: 'smooth' }); };
document.querySelector('#scrollQuest').onclick = () => document.querySelector('#quests').scrollIntoView({ behavior: 'smooth' });
overlay.onclick = event => { if (event.target === overlay) overlay.classList.remove('open'); };

async function start() {
  setLanguage(lang);
  accountMode('register');
  render();
  const { data, error } = await supabaseClient.auth.getSession();
  if (error) {
    accountMessage(error.message);
  } else if (data.session?.user) {
    try {
      await loadProfile(data.session.user);
      accountOverlay.classList.remove('open');
    } catch (profileError) {
      console.error('Could not load hunter profile:', profileError.message);
      accountMessage('Could not load your online data. Check the workout_logs table in Supabase SQL Editor.', 'Data online belum bisa dimuat. Cek tabel workout_logs di SQL Editor Supabase.');
      accountMode('login');
      accountOverlay.classList.add('open');
    }
  } else {
    accountOverlay.classList.add('open');
  }
}

void start();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(error => console.warn('Web app offline shell not installed:', error)));
}
