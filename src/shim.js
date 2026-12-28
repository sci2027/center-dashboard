// 대시보드(index.html)가 쓰는 저장 기능을 Firebase로 연결한다. 로그인은 센터 공용 비밀번호 하나.
import { initializeApp } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut, connectAuthEmulator } from 'firebase/auth';
import { initializeFirestore, doc, collection, getDoc, getDocs, setDoc, deleteDoc, onSnapshot, query, where, writeBatch, connectFirestoreEmulator } from 'firebase/firestore';
import { firebaseConfig, LOGIN_EMAIL, EMULATOR } from './config.js';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const fs = initializeFirestore(app, { ignoreUndefinedProperties: true });
if (EMULATOR) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(fs, '127.0.0.1', 8080);
}

const fail = code => Object.assign(new Error(code), { code });
// 저장이 확인될 때까지 기다린다. 확인이 늦으면 저장된 것처럼 보이지 않게 알린다
async function done(p) {
  if (!navigator.onLine) throw fail('offline');
  let t;
  try {
    return await Promise.race([p(), new Promise((_, no) => { t = setTimeout(() => no(fail('slow')), 20000); })]);
  } catch (e) {
    throw e.code === 'permission-denied' ? fail('invalid_argument') : e.code === 'resource-exhausted' ? fail('quota_exceeded') : e;
  } finally { clearTimeout(t); }
}
const wrap = s => ({ id: s.id, exists: s.exists(), data: () => s.data(), metadata: s.metadata });
const wrapAll = s => ({ docs: s.docs.map(wrap), metadata: s.metadata });
const wrapDoc = ref => ({
  id: ref.id,
  get: () => done(() => getDoc(ref)).then(wrap),
  set: d => done(() => setDoc(ref, d)),
  update: d => done(() => setDoc(ref, d, { merge: true })),
  delete: () => done(() => deleteDoc(ref)),
  onSnapshot: (ok, no) => onSnapshot(ref, s => ok(wrap(s)), no),
});
const db = {
  doc: p => wrapDoc(doc(fs, p)),
  collection: p => ({
    doc: id => wrapDoc(id ? doc(fs, p, id) : doc(collection(fs, p))),
    where: (f, op, v) => ({ get: () => done(() => getDocs(query(collection(fs, p), where(f, op, v)))).then(wrapAll) }),
    onSnapshot: (ok, no) => onSnapshot(collection(fs, p), { includeMetadataChanges: true }, s => ok(wrapAll(s)), no),
  }),
};
const download = (filename, data, type) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = filename;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
};

// 로그인 화면
const box = document.createElement('div');
box.id = 'login';
box.innerHTML = `<form><h1>사업 실적 대시보드</h1><label>비밀번호<input type="password" id="lpw" autocomplete="current-password" required></label><p id="lerr" role="alert"></p><button class="go">로그인</button></form>`;
const style = document.createElement('style');
style.textContent = `#login{position:fixed;inset:0;z-index:50;background:var(--bg);display:grid;place-items:center;padding:20px}#login[hidden]{display:none}#login form{width:100%;max-width:340px;display:grid;gap:14px}#login h1{margin:0}#lerr{color:var(--bad);margin:0;min-height:1.5em}#web{margin-top:48px}`;
document.head.append(style);
document.body.append(box);
const $ = id => document.getElementById(id);
box.hidden = true;
box.querySelector('form').onsubmit = async e => {
  e.preventDefault();
  const b = box.querySelector('button');
  b.disabled = true; $('lerr').textContent = '';
  try { await signInWithEmailAndPassword(auth, LOGIN_EMAIL, $('lpw').value); $('lpw').value = ''; }
  catch (x) {
    $('lerr').textContent = /wrong-password|invalid-credential|user-not-found|invalid-login/.test(x.code) ? '비밀번호가 맞지 않습니다.'
      : x.code === 'auth/too-many-requests' ? '여러 번 틀려서 잠시 막혔습니다. 몇 분 뒤에 다시 해 주세요.'
      : '로그인하지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.';
  } finally { b.disabled = false; }
};
let signedIn = false;
const ready = new Promise(ok => onAuthStateChanged(auth, u => {
  if (u) { signedIn = true; box.hidden = true; ok(db); }
  else if (signedIn) location.reload(); // 로그아웃하면 화면에 남은 실적을 지운다
  else { box.hidden = false; $('lpw').focus(); }
}));

// 백업과 로그아웃 (목표·입력자 탭 아래)
const PATH = /^(settings\/people|goals\/\d{4}|totals\/\d{4}|years\/\d{4}\/(records|surveys)\/[\w-]{1,100})$/;
const YEARS = () => { const n = new Date().getFullYear(); return Array.from({ length: 12 }, (_, i) => n - 8 + i); };
async function exportAll() {
  const docs = {}, one = async p => { const s = await getDoc(doc(fs, p)); if (s.exists()) docs[p] = s.data(); };
  await one('settings/people');
  await Promise.all(YEARS().flatMap(y => [one('goals/' + y), one('totals/' + y), ...['records', 'surveys'].map(async c => {
    (await getDocs(collection(fs, `years/${y}/${c}`))).forEach(d => { docs[`years/${y}/${c}/${d.id}`] = d.data(); });
  })]));
  return docs;
}
async function importAll(docs) {
  const all = Object.entries(docs);
  if (!all.length || all.some(([p, d]) => !PATH.test(p) || !d || typeof d !== 'object' || Array.isArray(d))) throw fail('bad-file');
  const have = await exportAll(), add = all.filter(([p]) => !(p in have));
  for (let i = 0; i < add.length; i += 400) {
    const b = writeBatch(fs);
    for (const [p, d] of add.slice(i, i + 400)) b.set(doc(fs, p), d);
    await done(() => b.commit());
  }
  return { added: add.length, kept: all.length - add.length };
}
const web = document.createElement('section');
web.id = 'web';
web.innerHTML = `<h2>백업과 로그아웃</h2><p class="note">백업 파일에는 실적, 만족도, 목표, 입력자가 모두 들어 있습니다. 백업을 불러오면 없는 기록만 추가하고, 이미 있는 기록은 바꾸지 않습니다.</p><div class="row"><button type="button" id="bk">백업 파일 저장</button><button type="button" id="rs">백업 파일 불러오기</button><button type="button" id="lo">로그아웃</button><input type="file" id="rf" accept=".json,application/json" hidden></div><p id="bmsg" role="status"></p>`;
document.getElementById('v-goals').append(web);
const say = t => { $('bmsg').textContent = t; };
$('lo').onclick = () => signOut(auth);
$('bk').onclick = async () => {
  try {
    const docs = await done(exportAll);
    download(`사업실적_백업_${new Date().toLocaleDateString('sv')}.json`, JSON.stringify({ v: 1, docs }), 'application/json');
    say(`${Object.keys(docs).length}개 항목을 백업했습니다.`);
  } catch { say('백업하지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.'); }
};
$('rs').onclick = () => $('rf').click();
$('rf').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  say('불러오는 중입니다.');
  try {
    let j; try { j = JSON.parse(await f.text()); } catch { throw fail('bad-file'); }
    if (j?.v !== 1 || !j.docs) throw fail('bad-file');
    const r = await importAll(j.docs);
    say(`${r.added}개 항목을 추가했습니다.${r.kept ? ` 이미 있는 ${r.kept}개는 그대로 두었습니다.` : ''}`);
  } catch (x) { say(x.code === 'bad-file' ? '이 앱의 백업 파일이 아닙니다.' : '불러오지 못했습니다. 인터넷 연결을 확인하고 다시 해 주세요.'); }
};

window.claude = {
  use: async k => k === 'db' ? ready : k === 'downloads' ? { save: async o => download(o.filename, o.data, 'text/csv;charset=utf-8') } : null,
};
