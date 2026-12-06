// remindersound-check.mjs: `remindersound.js` after its texts moved to the table (Decision 695): the sound dialog's markup (for all reminders, for one reminder with its own setting and
// with none, with no native side) and `alertSummary` compared with the previous module, with a stub native bridge and a simulated page. Needs esbuild.
// Usage, from the repo root: node scripts/sandbox/remindersound-check.mjs <previous remindersound.js>
import { execFileSync } from 'child_process'; import fs from 'fs'; import os from 'os'; import path from 'path';
const o=fs.mkdtempSync(path.join(os.tmpdir(),'rs-')); 
const prevPath=process.argv[2]; if(!prevPath){console.log('usage: node scripts/sandbox/remindersound-check.mjs <previous remindersound.js>');process.exit(2);}
fs.copyFileSync(prevPath,'src/js/_old_rs.js');
for (const [f,n] of [['_old_rs.js','old'],['remindersound.js','new']]) execFileSync('npx',['esbuild',`src/js/${f}`,'--bundle','--format=esm','--platform=node',`--outfile=${o}/${n}.mjs`,'--log-level=error','--packages=external']);
fs.unlinkSync('src/js/_old_rs.js');
const bridge={getConfig:()=>JSON.stringify({mode:'alarm',uri:'u2',hasFile:true,fileTitle:'x.mp3',rise:true,vibrate:true}),listSounds:(k)=>JSON.stringify([{u:'u1',t:'One <b>'},{u:'u2',t:'Two'}]),getReminderConfig:()=>'null',stopPreview(){},canFullScreen:()=>false,channelId:()=>'c'};
async function run(file,opts,hasBridge){
  let el;
  globalThis.document={documentElement:{lang:'en',getAttribute:()=>null},querySelectorAll:()=>[],createElement:()=>({setAttribute(){},remove(){},querySelector:()=>({classList:{toggle(){}},onfocus:null}),addEventListener(){},set innerHTML(v){this._h=v},get innerHTML(){return this._h}}),body:{appendChild(e){el=e}}};
  const m=await import(`${o}/${file}.mjs?${Math.random()}`);
  globalThis.window=hasBridge?{ArklySound:bridge}:{};
  globalThis.document0={createElement:()=>({setAttribute(){},remove(){},querySelector:()=>({classList:{toggle(){}},onfocus:null}),addEventListener(){},set innerHTML(v){this._h=v},get innerHTML(){return this._h}}),body:{appendChild(e){el=e}},querySelector:()=>({})};
  m.openSoundDialog(opts); await new Promise(r=>setTimeout(r,20));
  return [el._h, m.alertSummary({mode:'notification',vibrate:true}), m.alertSummary(null), m.alertSummary({mode:'none'})].join('\n');
}
let bad=0;
for (const [name,opts,hb] of [['global',{},true],['single-own',{reminder:{initial:{mode:'file',vibrate:true,rise:true}}},true],['single-same',{reminder:{initial:null}},true],['no bridge',{},false],['no bridge single',{reminder:{}},false]]) {
  const a=await run('old',opts,hb), b=await run('new',opts,hb);
  console.log(name, a===b?'identical':'DIFFERENT'); if(a!==b){bad++;console.log(a.slice(0,600));console.log(b.slice(0,600));}
}
process.exit(bad?1:0);
