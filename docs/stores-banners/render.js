// STORESバナーをPNGに書き出す: node docs/stores-banners/render.js [出力先]
const {chromium}=require('playwright');const path=require('path');const fs=require('fs');
const out=process.argv[2]||path.join(__dirname,'_out');fs.mkdirSync(out,{recursive:true});
(async()=>{const b=await chromium.launch();
for(const f of fs.readdirSync(__dirname).filter(f=>f.endsWith('.html'))){
  const [w,h]=f.match(/(\d+)x(\d+)/).slice(1).map(Number);
  const p=await b.newPage({viewport:{width:w,height:h}});
  await p.goto('file://'+path.join(__dirname,f));await p.waitForLoadState('networkidle');
  await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(400);
  await p.screenshot({path:path.join(out,f.replace('.html','.png'))});await p.close();console.log(f)}
await b.close()})();
