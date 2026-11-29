#!/usr/bin/env python3
"""作成済みの Excel 伝票に、お客様からの返信で確定した内容を反映する。

伝票の「お届けした物のチェックリスト」の行を、B列の項目名（パネル・ナンバー・タペストリー・
バンボ・クーファン・ラタンチェア・テーブルクロス・床敷クロス・レンタルクロス など）から探して
〇／× と（　）内の種類を書き換える。あわせて時間指定（G25）・日程（F18）・
追加オプション（D26）・備考欄（D27）も更新できる。

チェックリストに行がない項目は、追加オプション欄（D26）か備考欄（D27）に書き、
「要手書き」として出力する（報告でオーナーに知らせること）。

例:
  python3 update-slip.py --in old.xlsx --out new.xlsx \
      --panel "HAPPY BIRTHDAY" --number 1 --add-option ラタンチェア \
      --note "メールでHAPPY BIRTHDAYパネル確定・チェア追加購入済み"
"""
import argparse
import re
import sys

from openpyxl import load_workbook
from openpyxl.styles import Alignment

CENTER = Alignment(horizontal='center', vertical='center')

# オプション名 → チェックリストの項目名に含まれる語
OPTION_LABELS = {
    'ラタン': ['ラタン'], 'チェア': ['ラタン', 'チェア'],
    'バンボ': ['バンボ'],
    'クーファン.box': ['クーファン.box', 'アクリル'], 'アクリル': ['クーファン.box', 'アクリル'],
    'クーファン': ['クーファン'],
    'テーブルクロス': ['テーブルクロス', 'レンタルクロス'],
    '床敷': ['床敷', 'レンタルクロス'],
    'レンタルクロス': ['レンタルクロス', 'テーブルクロス'],
    'ケーキ台': ['ケーキ台'], 'クレイケーキ': ['クレイケーキ'],
}


def checklist_rows(ws):
    """チェックリストの範囲（見出し行の次から「〇万が一」の前まで）の {行: 項目名}。"""
    start = next((r for r in range(1, 80)
                  if 'チェックリスト' in str(ws.cell(r, 2).value or '')), 29)
    rows = {}
    for r in range(start + 1, start + 40):
        v = str(ws.cell(r, 2).value or '').strip()
        if v.startswith('〇'):
            break
        if v:
            rows[r] = v
    return rows


def find_row(rows, words, exclude=()):
    for r, label in rows.items():
        if any(w in label for w in words) and not any(x in label for x in exclude):
            return r
    return None


def mark_on(ws, row, label=None):
    if label:
        ws.cell(row=row, column=2).value = label
    ws.cell(row=row, column=4).value = '〇'
    for col in (6, 7, 8):  # 発送時・到着時・返却前の欄の「×」を消す
        if ws.cell(row=row, column=col).value == '×':
            ws.cell(row=row, column=col).value = None


def mark_off(ws, row):
    for col in (4, 6, 7, 8):
        c = ws.cell(row=row, column=col)
        c.value = '×'
        c.alignment = CENTER


def append(ws, ref, text):
    cur = str(ws[ref].value or '').strip()
    if text and text not in cur:
        ws[ref] = f'{cur}　{text}' if cur else text


def relabel(label, value):
    """「ナンバー（　　　）」→「ナンバー（1）」。括弧がなければ付ける。"""
    base = re.sub(r'（[^）]*）\s*$', '', label).strip()
    return f'{base}（{value}）'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--in', dest='src', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--panel', help='HAPPY BIRTHDAY / HALF BIRTHDAY')
    ap.add_argument('--number', help='1〜3、または「なし」')
    ap.add_argument('--tapestry', help='例: HALF BIRTHDAY')
    ap.add_argument('--add-option', action='append', default=[],
                    help='追加されたオプション（ラタンチェア、バンボ、クーファン、テーブルクロス、床敷クロス など）')
    ap.add_argument('--remove-option', action='append', default=[])
    ap.add_argument('--time', help='時間指定（例: 午前中、14-16時）')
    ap.add_argument('--schedule', help='日程（例: 1/22(金)～1/24(日)）')
    ap.add_argument('--note', help='備考欄に追記する一文')
    a = ap.parse_args()

    wb = load_workbook(a.src)
    ws = wb.active
    rows = checklist_rows(ws)
    done, manual = [], []

    if a.panel:
        r = find_row(rows, ['パネル'])
        if r:
            mark_on(ws, r, relabel(rows[r], a.panel))
            done.append(f'パネル→{a.panel}')
        else:
            append(ws, 'D27', f'パネル：{a.panel}')
            manual.append(f'パネル（{a.panel}）：チェックリストに行なし、備考欄に記入')

    if a.number:
        n = a.number.translate(str.maketrans('１２３', '123'))
        r = find_row(rows, ['ナンバー'])
        if not r:
            append(ws, 'D27', f'ナンバー：{n}')
            manual.append(f'ナンバー（{n}）：チェックリストに行なし、備考欄に記入')
        elif re.fullmatch(r'なし|不要|無し', n):
            if 'タペストリー' in rows[r] and a.tapestry:
                pass  # 共用行はタペストリー側で書く
            else:
                mark_off(ws, r)
                done.append('ナンバー→なし')
        else:
            mark_on(ws, r, relabel(rows[r], f'ナンバー{n}' if 'タペストリー' in rows[r] else n))
            done.append(f'ナンバー→{n}')

    if a.tapestry:
        r = find_row(rows, ['タペストリー'])
        if r:
            mark_on(ws, r, relabel(rows[r], a.tapestry))
            done.append(f'タペストリー→{a.tapestry}')
        else:
            append(ws, 'D27', f'タペストリー：{a.tapestry}')
            manual.append(f'タペストリー（{a.tapestry}）：チェックリストに行なし、備考欄に記入')

    for o in a.add_option:
        key = next((k for k in OPTION_LABELS if k in o), None)
        exclude = ('.box', 'アクリル') if key == 'クーファン' else ()
        r = find_row(rows, OPTION_LABELS[key], exclude) if key else None
        append(ws, 'D26', o)
        if r:
            mark_on(ws, r)
            done.append(f'{o}→〇（{rows[r]}）')
        else:
            manual.append(f'{o}：チェックリストに行なし、追加オプション欄にのみ記入')

    for o in a.remove_option:
        key = next((k for k in OPTION_LABELS if k in o), None)
        exclude = ('.box', 'アクリル') if key == 'クーファン' else ()
        r = find_row(rows, OPTION_LABELS[key], exclude) if key else None
        if r:
            mark_off(ws, r)
            done.append(f'{o}→×')
        else:
            manual.append(f'{o}の取り消し：チェックリストに行なし')

    if a.time:
        ws['G25'] = a.time
        done.append(f'時間指定→{a.time}')
    if a.schedule:
        ws['F18'] = a.schedule
        done.append(f'日程→{a.schedule}')
    if a.note:
        append(ws, 'D27', a.note)
        done.append('備考欄に追記')

    wb.save(a.out)
    print('反映: ' + (' / '.join(done) or 'なし'))
    if manual:
        print('要手書き: ' + ' / '.join(manual))


if __name__ == '__main__':
    main()
