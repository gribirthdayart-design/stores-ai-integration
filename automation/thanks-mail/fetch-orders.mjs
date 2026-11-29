#!/usr/bin/env node
// STORES API から指定日（既定: 前日・日本時間）の注文を取得し、
// 購入お礼メール作成に必要な情報と「確認が必要か」の判定ヒントを JSON で出力する。
//
// 使い方:
//   node automation/thanks-mail/fetch-orders.mjs              # 前日分
//   node automation/thanks-mail/fetch-orders.mjs 2026-11-28   # 日付指定
//
// Claude のクラウド環境では Node がプロキシを使うよう、次の変数を付けて実行する:
//   NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt node ...
//
// 認証: Authorization ヘッダーで STORES_API_KEY を送る。
// Claude のクラウド環境ではプロキシがキーを差し込むので、変数は未設定でよい。

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const API = 'https://api.stores.dev/retail/202211/orders';
const here = dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(readFileSync(join(here, 'set-options.json'), 'utf8'));

function jstDate(offsetDays = 0) {
  const d = new Date(Date.now() + 9 * 3600e3 + offsetDays * 86400e3);
  return d.toISOString().slice(0, 10);
}

const target = process.argv[2] || jstDate(-1);
if (!/^\d{4}-\d{2}-\d{2}$/.test(target)) {
  console.error('日付は YYYY-MM-DD で指定してください');
  process.exit(1);
}

async function fetchOrders() {
  // 対象日で絞り込み（ordered_at_from/to）、offset でページ送り。
  // 念のため後段でも日付で絞り込む。
  const next = new Date(Date.parse(`${target}T00:00:00+09:00`) + 86400e3);
  const to = new Date(next.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
  const range = `ordered_at_from=${encodeURIComponent(`${target}T00:00:00+09:00`)}` +
    `&ordered_at_to=${encodeURIComponent(`${to}T00:00:00+09:00`)}`;
  const all = [];
  for (let offset = 0; offset < 1000; offset += 100) {
    const res = await fetch(`${API}?limit=100&offset=${offset}&${range}`, {
      headers: { Authorization: `Bearer ${process.env.STORES_API_KEY || 'proxy-injected'}` },
    });
    if (!res.ok) throw new Error(`STORES API ${res.status}: ${await res.text()}`);
    const { orders = [] } = await res.json();
    all.push(...orders);
    const oldest = orders.at(-1)?.ordered_at?.slice(0, 10);
    if (orders.length < 100 || (oldest && oldest < target)) break;
  }
  return all;
}

const TIME_SLOT = /午前|最短|(?:14|16|18|19)\s*時?\s*(?:[-‐ー－〜~～]|から)\s*(?:16|18|20|21)/;
const TIME_NONE = /(?:時間|配送|配達)?指定\s*(?:な[しい]|無し)|時間指定なし/;
const OPTION_WORD = /ナンバー|タペストリー|バナー|パネル|birth|バースデ|ハーフ|1\s*\/\s*[2２]/i;
const OPTION_NONE = /(?:無料オプション|オプション|ナンバー)\s*(?:は)?\s*(?:不要|無し|なし|いらない)|^①\s*(?:不要|なし|無し)/m;
const DIGIT = /[1-3１-３]/;
// 有料オプション（セットの商品ページで「★〜追加」として購入するもの）
const PAID_OPTIONS = [
  { name: 'ラタンチェア', price: 3800, remarks: /チェア/, ordered: /チェア/ },
  { name: 'バンボ', price: null, remarks: /バンボ/, ordered: /バンボ/ },
  { name: 'クーファン', price: null, remarks: /クーファン/, ordered: /クーファン/ },
  { name: 'テーブルクロス', price: 700, remarks: /テーブルクロス/, ordered: /テーブルクロス/ },
  { name: '床敷クロス', price: 700, remarks: /床(?:敷|用)/, ordered: /床/ },
];
const DATE_IN_TEXT =/(?:\d{4}年)?\d{1,2}\s*(?:月|\/|／)\s*\d{1,2}\s*日?(?![\d\s]*(?:タペ|ハーフ|half|バースデ))(?:\s*(?:\([^)]*\)|（[^）]*）|[㈪-㈰]))?|(?<![\d/／月泊])\d{1,2}日(?:\s*(?:\([^)]*\)|（[^）]*）))?/gi;
const USAGE_DATE =/(?:利用|使用|撮影|使う|お祝い|誕生日|パーティ)(?:予定|希望)?日|\d{1,2}\s*[日/／]\s*\d{0,2}\s*日?\s*(?:\([^)]*\)|（[^）]*）|[㈪-㈰])?\s*(?:に|の|から)?[^\n]{0,6}(?:利用|使用|撮影|使う|お祝い|使います)/;

function analyze(order) {
  const items = (order.deliveries || []).flatMap((d) => d.items || []);
  const setItem =
    items.find((i) => config.sets[i.item_id]) ||
    [...items].sort((a, b) => b.regular_price - a.regular_price)[0];
  const setConf = setItem ? config.sets[setItem.item_id] : undefined;
  const remarks = (order.remarks || '').trim();
  const addOns = items.filter((i) => i !== setItem);
  const timeAddOn = addOns.find((i) => /お届け希望時間帯/.test(i.variation_name || ''));

  const timeSpecified = Boolean(timeAddOn) || TIME_SLOT.test(remarks) || TIME_NONE.test(remarks);
  const optionNone = OPTION_NONE.test(remarks);
  const optionMentioned = optionNone || OPTION_WORD.test(remarks) || /^①\s*[1-3１-３]/m.test(remarks);
  // 「ナンバー」と書いてあるが番号がない（例: 「①真鍮風ナンバー」）
  // パネル型はナンバーが任意なので対象外
  const numberWithoutDigit =
    setConf?.type !== 'panel_wood' &&
    /ナンバー/.test(remarks) && !optionNone &&
    !remarks.split('\n').some((l) => /ナンバー/.test(l) && DIGIT.test(l.replace(/ナンバー.*?の種類/, '')));
  // パネル型でパネルの種類が書かれていない
  const panelMissing =
    setConf?.type === 'panel_wood' && !/パネル|birth|バースデ|ハーフ|half/i.test(remarks);

  // 「〇日に利用」「利用日〇/〇」「〇日から撮影」など、利用日の記載
  // → 前日着の希望かどうかを必ず確認する
  const usageDateMatch = remarks.match(USAGE_DATE);
  // 備考に書かれた日付（到着日・返却日の復唱に使う）
  const datesInRemarks = [...remarks.matchAll(DATE_IN_TEXT)].map((m) => m[0].trim());

  // 備考で有料オプション（チェア・バンボ・クーファン・テーブルクロス・床敷クロス）を
  // 希望しているのに、注文に含まれていないもの → 追加購入のお願いが必要
  const addOnText = addOns.map((i) => `${i.name} ${i.variation_name}`).join(' ');
  const paidOptionsNotOrdered = PAID_OPTIONS
    .filter((p) => p.remarks.test(remarks) && !p.ordered.test(addOnText))
    .map((p) => ({ name: p.name, price: p.price }));

  const tx = order.transactions?.[0];
  const unpaidConvenience = tx?.type === 'convenience_store_payment' && !tx.paid_at;
  const b = order.billing_address || {};
  const s = order.deliveries?.[0]?.shipping_address || {};

  const needs = [];
  if (!timeSpecified) needs.push('time');
  if (!optionMentioned || numberWithoutDigit || panelMissing) needs.push('option');
  if (usageDateMatch) needs.push('arrival');
  if (paidOptionsNotOrdered.length) needs.push('paid_option_purchase');

  return {
    number: order.number,
    ordered_at: order.ordered_at,
    customer_name: `${b.last_name || s.last_name || ''} ${b.first_name || s.first_name || ''}`.trim(),
    email: order.email,
    payment: tx?.type || null,
    unpaid_convenience: unpaidConvenience,
    set: setItem
      ? {
          item_id: setItem.item_id,
          name: setItem.name,
          variation: setItem.variation_name,
          option_type: setConf?.type || null,
          option_type_confirmed: setConf?.confirmed ?? false,
          ask_block: setConf ? config.types[setConf.type].ask_block : null,
        }
      : null,
    add_ons: addOns.map((i) => `${i.name} / ${i.variation_name}`),
    remarks,
    hints: {
      time_specified: timeSpecified,
      option_mentioned: optionMentioned,
      option_none: optionNone,
      number_without_digit: numberWithoutDigit,
      panel_missing: panelMissing,
      usage_date_mention: usageDateMatch ? usageDateMatch[0] : null,
      dates_in_remarks: datesInRemarks,
      paid_options_not_ordered: paidOptionsNotOrdered,
      needs_confirmation: needs,
      date_from_remarks: /その他の日程|事前に/.test(setItem?.variation_name || ''),
    },
  };
}

const orders = (await fetchOrders()).filter((o) => o.ordered_at?.slice(0, 10) === target);
const out = orders
  .filter((o) => !o.cancel_amount || o.cancel_amount < o.sales_amount)
  .map(analyze)
  .sort((a, b) => a.ordered_at.localeCompare(b.ordered_at));

console.log(JSON.stringify({ date: target, count: out.length, orders: out }, null, 2));
