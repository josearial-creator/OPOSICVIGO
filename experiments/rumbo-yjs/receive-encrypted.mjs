import {openRevision} from './revision-envelope.mjs';
import {commitPage,readRevisionStore} from './revision-store.mjs';
import {readEncryptedStore,commitEncryptedPage} from './encrypted-store.mjs';
// Synthetic integration; explicit encrypted mode for the isolated store.
export async function receiveEncryptedPage({db,page,key,crypto=globalThis.crypto,encrypted=false,expectedCursor}){
 const {cursor}=encrypted?await readEncryptedStore(db,key,crypto):await readRevisionStore(db);
 if(expectedCursor!==undefined&&cursor!==expectedCursor)throw Error('Cursor changed during download');
 if(!page||!Array.isArray(page.updates)||page.updates.length>50)throw Error('Invalid page');
 const safePage={cursor:page.cursor,more:page.more,updates:[]},decoded=[];
 let total=0;
 for(const row of page.updates){
  if(typeof row?.envelope!=='string'||row.envelope.length>349528)throw Error('Invalid envelope');
  total+=row.envelope.length;if(total>4*1024*1024)throw Error('Page byte limit');
  const bytes=Uint8Array.from(atob(row.envelope),c=>c.charCodeAt(0));
  const id=row.id,seq=row.seq;
  decoded.push(await openRevision(bytes,id,key,crypto));
  safePage.updates.push({id,seq});
 }
 return encrypted?commitEncryptedPage(db,{expectedCursor:cursor,page:safePage,decoded,key,crypto}):commitPage(db,{expectedCursor:cursor,page:safePage,decoded});
}
