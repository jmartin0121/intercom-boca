import fs from 'node:fs/promises';
import {build} from 'esbuild';
const preview=process.argv.includes('--unconfigured');
const url=process.env.INTERCOM_SUPABASE_URL??'',key=process.env.INTERCOM_SUPABASE_PUBLISHABLE_KEY??'';
if(!preview&&(!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url)||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)))throw Error('Configura URL y clave publicable. No uses claves secretas.');
const expected=process.env.INTERCOM_APPROVED_PROJECT_REF??'';
if(!preview&&(!/^[a-z0-9]{20}$/.test(expected)||url!=='https://'+expected+'.supabase.co'))throw Error('Verifica la referencia del proyecto exclusivo de Intercom.');
await fs.mkdir('dist',{recursive:true});
await build({entryPoints:['app/app.mjs'],outfile:'dist/app.js',bundle:true,target:['es2022'],minify:true,define:{CONFIG_URL:JSON.stringify(preview?'':url),CONFIG_KEY:JSON.stringify(preview?'':key)}});
for(const file of ['index.html','manifest.webmanifest','sw.js','offline.html'])await fs.copyFile('app/'+file,'dist/'+file);
await fs.cp('app/icons','dist/icons',{recursive:true});
const endpoint=preview?"'self'":url+' '+url.replace('https:','wss:');
await fs.writeFile('dist/_headers',`/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  X-Frame-Options: DENY
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Content-Security-Policy: default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; script-src 'self'; manifest-src 'self'; worker-src 'self'; img-src 'self'; style-src 'self' 'unsafe-inline'; connect-src ${endpoint}
/sw.js
  Cache-Control: no-cache
/manifest.webmanifest
  Content-Type: application/manifest+json; charset=utf-8
`);
