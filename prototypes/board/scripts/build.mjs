import {build} from '../../human-base/node_modules/esbuild/lib/main.js';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {gzipSync} from 'node:zlib';

// Standalone board: page, three.js, chess.js and the pawn model in one file.
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const pawn=path.resolve(root,'../white-pawn'),human=path.resolve(root,'../human-base'),rookDir=path.resolve(root,'../white-rook/assets');
const bundleOf=entry=>build({entryPoints:[path.join(root,entry)],nodePaths:[path.join(root,'node_modules'),path.join(pawn,'node_modules'),path.join(human,'node_modules')],bundle:true,minify:true,write:false,format:'iife',legalComments:'inline',target:'es2022'});
const [bundle,labBundle]=await Promise.all([bundleOf('src/board.mjs'),bundleOf('src/lab.mjs')]);
const [template,labTemplate,css,titleCss,labCss,three,chess,model]=await Promise.all([
 readFile(path.join(root,'src/index.html'),'utf8'),readFile(path.join(root,'src/lab.html'),'utf8'),readFile(path.join(root,'src/style.css'),'utf8'),readFile(path.join(root,'src/title.css'),'utf8'),readFile(path.join(root,'src/lab.css'),'utf8'),
 readFile(path.join(human,'licenses/three-MIT.txt'),'utf8'),readFile(path.join(root,'node_modules/chess.js/LICENSE'),'utf8'),
 readFile(path.join(pawn,'assets/white-pawn.glb'))
]);
// The white rook (prototypes/white-rook): model, its hammer and shield, and
// the hold pose with the corrective shape keys. All three models are built
// in gzipped; the page unpacks them at start (DecompressionStream).
const [rook,rookProps,rookRig]=await Promise.all(['white-rook.glb','white-rook-props.glb','white-rook-rig.json'].map(f=>readFile(path.join(rookDir,f))));
const gz=bytes=>gzipSync(bytes,{level:9}).toString('base64');
const embed=(page,id,marker,bytes)=>page.replace(`<script id="${id}" type="application/octet-stream">${marker}</script>`,()=>`<script id="${id}" type="application/octet-stream" data-encoding="gzip">${gz(bytes)}</script>`);
// Oswald (SIL OFL 1.1) for the start window, Cyrillic and Latin, built in
// so the page needs no network.
const oswald=path.join(root,'node_modules/@fontsource/oswald/files');
const fonts=(await Promise.all(['cyrillic','latin'].flatMap(set=>[600,700].map(async w=>{
 const data=(await readFile(path.join(oswald,`oswald-${set}-${w}-normal.woff2`))).toString('base64');
 const range=set==='cyrillic'?'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116':'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
 return`@font-face{font-family:"Oswald";font-style:normal;font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${data}) format("woff2");unicode-range:${range}}`;
})))).join('\n')+'\n/* Oswald: SIL Open Font License 1.1, The Oswald Project Authors */\n';
const script=`/* Three.js MIT license:\n${three}\nchess.js BSD-2-Clause license:\n${chess}\n*/\n`+bundle.outputFiles[0].text;
// `--motion <file>` (repeatable) builds motion files into the board page; it
// loads them at start as if opened by hand (src/board.mjs, #motion-data).
const motions=await Promise.all(process.argv.flatMap((a,i)=>a==='--motion'?[process.argv[i+1]]:[]).map(async f=>({name:path.basename(f),text:await readFile(path.resolve(f),'utf8')})));
const motionData=JSON.stringify(motions).replaceAll('</','<\\/');
const html=template.replace('/*MOTIONS*/[]',()=>motionData).replace('/*FONTS*/',()=>fonts).replace('/*STYLE*/',()=>css+'\n'+titleCss).replace('/*SCRIPT*/',()=>script.replaceAll('</script','<\\/script')).replace('/*ROOK_RIG*/',()=>rookRig.toString('utf8').replaceAll('</','<\\/'));
const assembled=[['model-data','/*MODEL*/',model],['rook-data','/*ROOK*/',rook],['rook-props-data','/*ROOK_PROPS*/',rookProps]].reduce((page,[id,marker,bytes])=>{const next=embed(page,id,marker,bytes);if(next===page)throw Error('В шаблоне нет '+id);return next;},html);
const out=path.join(root,'board.html');
await writeFile(out,assembled);
console.log(`Standalone board: ${(Buffer.byteLength(assembled)/1048576).toFixed(1)} MiB, ${out}`+(motions.length?`, движения: ${motions.map(m=>m.name).join(', ')}`:''));

// Motion lab: the same pawn model, one clip on four lanes (lab.mjs).
const labScript=`/* Three.js MIT license:\n${three}\n*/\n`+labBundle.outputFiles[0].text;
const labHtml=labTemplate.replace('/*STYLE*/',()=>css+'\n'+labCss).replace('/*SCRIPT*/',()=>labScript.replaceAll('</script','<\\/script')).replace('/*MODEL*/',()=>model.toString('base64'));
const labOut=path.join(root,'motion-lab.html');
await writeFile(labOut,labHtml);
console.log(`Motion lab: ${(Buffer.byteLength(labHtml)/1048576).toFixed(1)} MiB, ${labOut}`);

// Optional hosted build: `node scripts/build.mjs --web <dir>` writes the page
// body without the document skeleton, with the pawn gzipped inline so the
// page stays under 16 MB; the rook and its props go next to it as gzipped
// base64 text, white-rook.txt and white-rook-props.txt (data-src, same
// address; the hosting serves text files, not .glb).
const web=process.argv.indexOf('--web');
if(web>0){
 const dir=path.resolve(process.argv[web+1]);await mkdir(dir,{recursive:true});
 const page=assembled.replace(/<script id="(rook-data|rook-props-data)"[^>]*>[^<]*<\/script>/g,(_,id)=>`<script id="${id}" type="application/octet-stream" data-encoding="gzip" data-text="base64" data-src="${id==='rook-data'?'white-rook.txt':'white-rook-props.txt'}"></script>`);
 await Promise.all([writeFile(path.join(dir,'white-rook.txt'),gz(rook)),writeFile(path.join(dir,'white-rook-props.txt'),gz(rookProps))]);
 const title=page.match(/<title>.*?<\/title>/)[0],style=page.match(/<style>[\s\S]*?<\/style>/)[0],body=page.match(/<body>([\s\S]*)<\/body>/)[1];
 const out=`${title}\n${style}\n${body}`;
 await writeFile(path.join(dir,'index.html'),out);
 console.log(`Web board: ${(Buffer.byteLength(out)/1048576).toFixed(1)} MiB, ${dir}`);
}
