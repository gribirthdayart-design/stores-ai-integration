S='stroke="#8a6f60" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"'
icons={
'flow':f'<svg viewBox="0 0 120 120"><circle cx="22" cy="30" r="9" {S}/><circle cx="22" cy="60" r="9" {S}/><circle cx="22" cy="90" r="9" {S}/><path d="M46 30h56M46 60h56M46 90h40" {S}/></svg>',
'open':f'<svg viewBox="0 0 120 120"><rect x="14" y="22" width="92" height="84" rx="14" {S}/><path d="M14 46h92M38 12v20M82 12v20M42 76l12 12 24-24" {S}/></svg>',
'photo':f'<svg viewBox="0 0 120 120"><path d="M14 40a10 10 0 0 1 10-10h16l8-12h24l8 12h16a10 10 0 0 1 10 10v50a10 10 0 0 1-10 10H24a10 10 0 0 1-10-10z" {S}/><circle cx="60" cy="64" r="19" {S}/></svg>',
'sets':f'<svg viewBox="0 0 120 120"><ellipse cx="46" cy="44" rx="22" ry="27" {S}/><ellipse cx="80" cy="52" rx="20" ry="25" {S}/><path d="M46 71l-4 7h8zM80 77l-4 7h8zM46 78c0 14 10 18 14 30M80 84c0 10-10 14-20 24" {S}/></svg>',
'shop':f'<svg viewBox="0 0 120 120"><path d="M16 48l10-28h68l10 28M16 48c0 9 7 14 15 14s14-5 14-14c0 9 7 14 15 14s15-5 15-14c0 9 6 14 14 14s15-5 15-14M24 62v42h72V62M50 104V80h20v24" {S}/></svg>',
}
items=[('flow','#f6e3d8','RESERVE','ご予約の流れ'),('open','#f4ead6','OPEN DATES','今週の空き'),('photo','#d3e6d8','GALLERY','お客様写真'),('sets','#ece5dd','DESIGNS','セット一覧'),('shop','#f3dfe2','SHOP','阪神梅田本店')]
head='<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Josefin+Sans:wght@400;600&family=Zen+Maru+Gothic:wght@700&display=swap"><style>*{margin:0;box-sizing:border-box}body{width:1080px;height:1920px;overflow:hidden}.c{width:1080px;height:1920px;display:flex;flex-direction:column;align-items:center;justify-content:center}.c svg{width:440px;height:440px}.en{font-family:"Josefin Sans";font-weight:600;font-size:68px;letter-spacing:.2em;color:#c0705d;margin-top:40px;padding-left:.22em}</style>'
for k,bg,en,jp in items:
  open(f'{k}.html','w').write(head+f'<div class="c" style="background:{bg}">{icons[k]}<div class="en">{en}</div></div>')
# preview row
cells=''.join(f'<div class="it"><div class="ring"><img src="{k}.png"></div><p>{jp}</p></div>' for k,bg,en,jp in items)
open('preview.html','w').write('<!doctype html><meta charset="utf-8"><style>body{margin:0;width:1170px;height:330px;background:#fff;font-family:sans-serif}.row{display:flex;gap:28px;padding:30px 20px}.ring{width:190px;height:190px;border-radius:50%;border:8px solid #dcdfe4;padding:8px}.ring img{width:100%;height:100%;border-radius:50%;object-fit:cover}.it p{text-align:center;font-size:30px;margin-top:14px;white-space:nowrap}</style><div class="row">'+cells+'</div>')
