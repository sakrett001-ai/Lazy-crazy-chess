import {build} from 'esbuild';
import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {gzipSync} from 'node:zlib';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const text=p=>readFile(p,'utf8');
let fonts='';
for(const [name,range] of [['latin','U+0000-00FF'],['cyrillic','U+0400-045F,U+0490-0491,U+2116']]){
 const bytes=await readFile('node_modules/@fontsource/oswald/files/oswald-'+name+'-600-normal.woff2');
 fonts+='@font-face{font-family:Oswald;font-style:normal;font-weight:600;src:url(data:font/woff2;base64,'+bytes.toString('base64')+') format("woff2");unicode-range:'+range+'}';
}
const bundle=await build({entryPoints:['src/main.mjs'],format:'iife',bundle:true,write:false,minify:true,target:'es2022',legalComments:'inline'});
const notices=await Promise.all(['three','chess.js','@fontsource/oswald'].map(k=>text('node_modules/'+k+'/LICENSE')));
let out=(await text('src/index.html')).replace('/*FONT*/',()=>fonts);
const css=await text('src/style.css');
const bg=await text('src/dusk.svg');
out=out.replace('/*CSS*/',()=>css).replace('<!--ART-->',()=>bg.replace('<svg ','<svg aria-hidden="true" preserveAspectRatio="xMidYMid slice" ')).replace('/*GAME*/',()=>('/*\n'+notices.join('\n')+'\n*/\n'+bundle.outputFiles[0].text).replaceAll('</script','<\\/script'));
const bytes=Buffer.byteLength(out);
if(bytes>1500000 || /data:(?:video\/|audio\/|model\/|application\/octet-stream)[^,]{0,80};base64,/i.test(out))
 throw Error('Unexpected content on startup');
await writeFile('Living-Chess.html',out);
const pack=await readFile('assets/rooks.bin.gz');
const hd=out.replace('<!--PACK-->',()=>'<script type="application/octet-stream" id="rook-pack">'+pack.toString('base64')+'</script>');
await writeFile('Living-Chess-HD.html',hd);
console.log({bytes,gzip:gzipSync(out,{level:9}).length,standaloneHD:Buffer.byteLength(hd)});
