// 사용: node build.mjs <index.html 원본> <config.js> <출력 파일>
// 대시보드 원본에 로그인과 Firebase 저장(shim.js)을 넣어 웹에 올릴 한 파일로 만든다
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
const [src, cfg, out] = process.argv.slice(2).map(p => resolve(p));
const { outputFiles: [js] } = await build({
  entryPoints: [new URL('shim.js', import.meta.url).pathname], bundle: true, minify: true, write: false, format: 'iife', target: 'es2021', charset: 'utf8', legalComments: 'none',
  nodePaths: (process.env.NODE_PATH || '').split(':').filter(Boolean),
  plugins: [{ name: 'config', setup: b => b.onResolve({ filter: /^\.\/config\.js$/ }, () => ({ path: cfg })) }],
});
let s = readFileSync(src, 'utf8');
const swap = (a, b) => { if (s.split(a).length !== 2) throw Error('원본에서 찾지 못함: ' + a.slice(0, 60)); s = s.replace(a, () => b); };
swap('claude.ai에 로그인한 상태에서 이 앱을 열었는지 확인하세요.', '인터넷 연결을 확인하고 새로고침하세요.');
swap("'이 계정은 보기만 할 수 있습니다. 앱 주인에게 편집자 권한을 요청하세요.'", "'저장 권한이 없습니다. 로그아웃한 뒤 다시 로그인해 주세요.'");
swap("'저장 공간이 가득 찼습니다.'", "'오늘 쓸 수 있는 무료 저장 한도를 넘었습니다. 내일 다시 해 주세요.':e?.code==='slow'?'저장 확인이 늦어지고 있습니다. 기록 탭에서 저장되었는지 먼저 확인해 주세요.'");
s = s.replace(/<meta name="claude:search"[^>]*>\n?/, '<meta name="robots" content="noindex">\n');
const i = s.indexOf('<script>');
s = s.slice(0, i) + '<script>' + js.text.replace(/<\/script/gi, '<\\/script') + '</script>\n' + s.slice(i);
writeFileSync(out, s);
console.log('만듦', out, Math.round(s.length / 1024) + 'KB');
