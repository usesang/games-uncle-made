// 초거대 출격의 파일 주소에 내용으로 만든 판 번호(?v=)를 붙인다: node tools/stamp_mega_sortie.mjs [--check]
// 번호가 없으면 휴대폰에 남은 옛 파일과 새 파일이 섞여 돌 수 있다. 게임의 코드나 글꼴을 고치면 올리기 전에 돌린다.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../games/mega-sortie/', import.meta.url));
const names = ['index.html', 'style.css', ...readdirSync(root).filter(f => f.endsWith('.js')).sort()];
const LINK = /((?:from '\.\/|src="|href="|url\(")(?:assets\/fonts\/)?[\w-]+\.(?:js|css|woff2))(?:\?v=\w+)?(?=['"])/g;
const plain = names.map(f => readFileSync(root + f, 'utf8').replace(/\r\n/g, '\n').replace(LINK, '$1'));
const hash = createHash('sha256');
for (const text of plain) hash.update(text);
for (const f of ['title', 'text']) hash.update(readFileSync(`${root}assets/fonts/${f}.woff2`));
const version = hash.digest('hex').slice(0, 8);
const stale = names.filter((f, i) => readFileSync(root + f, 'utf8').replace(/\r\n/g, '\n') !== plain[i].replace(LINK, `$1?v=${version}`));
if (process.argv.includes('--check')) {
  if (stale.length) { console.error(`판 번호가 맞지 않습니다(${stale.join(', ')}). node tools/stamp_mega_sortie.mjs를 돌리세요.`); process.exit(1); }
} else for (const f of stale) writeFileSync(root + f, plain[names.indexOf(f)].replace(LINK, `$1?v=${version}`));
console.log(version, stale.length ? `고친 파일 ${stale.length}` : '그대로');
