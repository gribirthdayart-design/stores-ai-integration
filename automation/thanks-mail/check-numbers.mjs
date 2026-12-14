#!/usr/bin/env node
// 同じ週に同じナンバーが重なっていないかを調べる。
// 真鍮風／ウッドとも1〜3はたくさんあるので対象外。4〜9は各1個ずつなので、同じ週に2件入ると重なり。
// 発送週は伝票転記と同じ考え方：レンタル開始日の2日前を含む週（月〜日）。
//
//   NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt NODE_NO_WARNINGS=1 \
//     node automation/thanks-mail/check-numbers.mjs [--json]
//
// 出力: 今後のレンタル（開始日が今日以降）について、ナンバーの一覧と「重なり」の一覧。
// 日程・ナンバーの読み取りは備考の文章からの推測を含むので、`uncertain` が付いたものは目で確認すること。

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const API = 'https://api.stores.dev/retail/202211/orders';
const here = dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(readFileSync(join(here, 'set-options.json'), 'utf8'));
const asJson = process.argv.includes('--json');
const LIMITED_FROM = 4; // 4〜9は各1個ずつ

const jstNow = new Date(Date.now() + 9 * 3600e3);
const today = jstNow.toISOString().slice(0, 10);
const z2h = (s) => s.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));

async function fetchRecentOrders(days = 150) {
  const from = new Date(Date.now() + 9 * 3600e3 - days * 86400e3).toISOString().slice(0, 10);
  const all = [];
  for (let offset = 0; offset < 3000; offset += 100) {
    const url = `${API}?limit=100&offset=${offset}&ordered_at_from=${encodeURIComponent(from + 'T00:00:00+09:00')}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${process.env.STORES_API_KEY || 'proxy-injected'}` } });
    if (!res.ok) throw new Error(`STORES API ${res.status}`);
    const { orders = [] } = await res.json();
    all.push(...orders);
    if (orders.length < 100) break;
  }
  return all;
}

// "12/18(金)～12/20(日)" / "1/16" / "1月16日" → YYYY-MM-DD（年は今日以降の一番近い日付）
// 年は「注文日の1週間前以降で一番近い日付」になるように決める
function toDate(m, d, orderedAt) {
  const base = (orderedAt || new Date().toISOString()).slice(0, 10);
  const y = +base.slice(0, 4);
  const floor = new Date(Date.parse(base + 'T00:00:00Z') - 7 * 86400e3).toISOString().slice(0, 10);
  for (const yy of [y, y + 1]) {
    const iso = `${yy}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (iso >= floor) return iso;
  }
  return null;
}

function findStart(variation, remarks, orderedAt) {
  const v = z2h(variation || '').match(/(\d{1,2})\s*\/\s*(\d{1,2})/);
  if (v && !/その他|お問い合わせ|事前に/.test(variation)) return { date: toDate(+v[1], +v[2], orderedAt), uncertain: false };
  const r = z2h(remarks || '');
  // 到着日の記載を優先（「2日到着」「29日到着希望」「12/8 午前中」など）
  const arrive = r.match(/(?:(\d{1,2})\s*[月/]\s*)?(\d{1,2})\s*日?\s*(?:の)?\s*(?:午前中?)?\s*(?:到着|着)/);
  const md = r.match(/(?<![\d/])(\d{1,2})\s*(?:月|\/)\s*(\d{1,2})/);
  if (arrive && arrive[1]) return { date: toDate(+arrive[1], +arrive[2], orderedAt), uncertain: true };
  if (md) return { date: toDate(+md[1], +md[2], orderedAt), uncertain: true };
  if (arrive && v) return { date: toDate(+v[1], +arrive[2], orderedAt), uncertain: true };
  return { date: null, uncertain: true };
}

function findNumber(remarks, setConf) {
  const r = z2h(remarks || '');
  if (/ナンバー\s*(?:は|の種類)?\s*[:：]?\s*(?:不要|なし|無し|必要なし|いらない)/.test(r)) return null;
  const pats = [
    /(真鍮|ウッド)?[^\n]{0,4}ナンバー[^\n\d]{0,12}【?\(?（?\s*([1-9])\b/,
    /([1-9])\s*(?:の数字|のナンバー)/,
    /①\s*([1-9])(?![\d/])/,
  ];
  let digit = null; let kind = null;
  const m0 = r.match(pats[0]);
  if (m0) { kind = m0[1] || null; digit = m0[2]; }
  else {
    const m1 = r.match(pats[1]) || r.match(pats[2]);
    if (m1) digit = m1[1];
  }
  if (!digit) {
    // 「ナンバー」の次の行に番号がある書き方（例: ウッドナンバーの番号\n【1】）
    const m2 = r.match(/ナンバー[^\n]*\n\s*[【(（]?\s*([1-9])\s*[】)）]?/);
    if (m2) digit = m2[1];
  }
  if (!digit) return null;
  if (!kind) kind = /ウッド/.test(r) ? 'ウッド' : /真鍮/.test(r) ? '真鍮' : null;
  const fromSet = setConf?.number_kind || null;
  return { digit: +digit, kind: kind || fromSet || '不明', kindGuessed: !kind };
}

function shipWeek(startIso) {
  const d = new Date(startIso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - 2);
  const dow = (d.getUTCDay() + 6) % 7; // 月=0
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10); // その週の月曜日
}

const orders = await fetchRecentOrders();
const rows = [];
for (const o of orders) {
  if (o.cancel_amount && o.cancel_amount >= o.sales_amount) continue;
  const items = (o.deliveries || []).flatMap((d) => d.items || []);
  const setItem = items.find((i) => config.sets[i.item_id] && /[\d]{1,2}\s*\/|その他|お問い合わせ|事前に/.test(i.variation_name || ''))
    || items.find((i) => config.sets[i.item_id])
    || [...items].sort((a, b) => b.regular_price - a.regular_price)[0];
  if (!setItem) continue;
  const setConf = config.sets[setItem.item_id];
  const num = findNumber(o.remarks, setConf);
  if (!num) continue;
  const start = findStart(setItem.variation_name, o.remarks, o.ordered_at);
  if (start.date && start.date < today) continue;
  const b = o.billing_address || {};
  rows.push({
    number: o.number,
    name: `${b.last_name || ''}${b.first_name || ''}`,
    set: setConf?.name || setItem.name.replace(/^【[^】]*】/, '').slice(0, 30),
    start: start.date,
    week: start.date ? shipWeek(start.date) : null,
    kind: num.kind,
    digit: num.digit,
    uncertain: start.uncertain || num.kindGuessed || !start.date,
  });
}

const groups = {};
for (const r of rows) {
  if (!r.week) continue;
  const key = `${r.week}|${r.kind}|${r.digit}`;
  (groups[key] ||= []).push(r);
}
const conflicts = Object.entries(groups)
  .filter(([k, list]) => list.length > 1 && +k.split('|')[2] >= LIMITED_FROM)
  .map(([k, list]) => { const [week, kind, digit] = k.split('|'); return { week, kind, digit: +digit, orders: list }; });
// 種類が「不明」のものは、真鍮・ウッドどちらとも重なる可能性があるので別に挙げる
const unknownKind = rows.filter((r) => r.kind === '不明' && r.week).filter((r) =>
  rows.some((x) => x !== r && x.week === r.week && x.digit === r.digit) && r.digit >= LIMITED_FROM);

rows.sort((a, b) => (a.start || '9').localeCompare(b.start || '9'));
if (asJson) {
  console.log(JSON.stringify({ today, rows, conflicts, unknownKind }, null, 2));
} else {
  console.log(`今日 ${today} 以降のレンタルでナンバー指定あり: ${rows.length}件`);
  for (const r of rows) console.log(`  ${r.start || '日程不明'} 週${r.week || '-'} ${r.kind}${r.digit} #${r.number} ${r.name} ${r.set}${r.uncertain ? ' (要目視)' : ''}`);
  console.log(conflicts.length ? '\n⚠ 重なり:' : '\n重なり: なし');
  for (const c of conflicts) console.log(`  週${c.week} ${c.kind}${c.digit}: ` + c.orders.map((o) => `#${o.number} ${o.name}(${o.start})`).join(' / '));
  if (unknownKind.length) {
    console.log('\n種類（真鍮／ウッド）不明で、同じ週・同じ番号があるもの:');
    for (const r of unknownKind) console.log(`  週${r.week} ?${r.digit} #${r.number} ${r.name}`);
  }
}
