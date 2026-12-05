import {build} from 'esbuild';
import {mkdir,copyFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=dirname(fileURLToPath(import.meta.url)),out=resolve(root,'sync-lab-dist');
await mkdir(out,{recursive:true});
await copyFile(resolve(root,'sync-lab.html'),resolve(out,'index.html'));
await build({entryPoints:[resolve(root,'sync-lab-ui.mjs')],bundle:true,format:'esm',platform:'browser',target:'es2022',outfile:resolve(out,'sync-lab.bundle.mjs'),minify:true});

await copyFile(resolve(root,'private-link.html'),resolve(out,'private-link.html'));
await build({entryPoints:[resolve(root,'private-link-ui.mjs')],bundle:true,format:'esm',platform:'browser',target:'es2022',outfile:resolve(out,'private-link.bundle.mjs'),minify:true});

await copyFile(resolve(root,'private-shell-sw.js'),resolve(out,'private-shell-sw.js'));
