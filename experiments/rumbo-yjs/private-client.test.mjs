import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto as crypto} from 'node:crypto';
import {createDeviceIdentity,createDeviceChallenge,verifyDeviceChallenge} from './device-identity.mjs';
import {createPrivateClient} from './private-client.mjs';
test('client enrolls, signs server challenge, reuses session and logs out',async()=>{
 const identity=await createDeviceIdentity(crypto),vaultId='ab'.repeat(16),admin='cd'.repeat(32),token='ef'.repeat(32);
 let enrolled=false,issued,logins=0,logout=false;
 const fetcher=async(url,init)=>{
  assert.equal(new URL(url).origin,'https://rumbo-private-sync-experiment.jose-arial.workers.dev');
  const path=new URL(url).pathname,p=init.body?JSON.parse(init.body):{};
  if(path.includes('/admin/'))assert.equal(init.headers.Authorization,'Bearer '+admin);
  if(path.endsWith('challenge')){issued=createDeviceChallenge({vaultId,deviceId:identity.deviceId,crypto});return Response.json(issued);}
  if(path.endsWith('/enroll')||path.endsWith('/login')){
   assert.deepEqual(p.challenge,issued);
   assert.equal(await verifyDeviceChallenge({challenge:p.challenge,publicJwk:identity.publicJwk,signature:Uint8Array.from(Buffer.from(p.signature,'hex')),crypto}),true);
   if(path.endsWith('/enroll')){enrolled=true;return Response.json({ok:true});}
   assert.equal(enrolled,true);logins++;return Response.json({token,expiresAt:Date.now()+3600000});
  }
  if(path.endsWith('/logout')){assert.equal(init.headers.Authorization,'Bearer '+token);logout=true;return Response.json({ok:true});}
  throw Error('Unexpected path');
 };
 const client=createPrivateClient({identity,vaultId,crypto,fetcher});
 await client.enroll(admin);
 const result=await Promise.all([client.connect(),client.connect()]);
 assert.equal(logins,1);assert.equal('token' in result[0],false);
 await client.disconnect();assert.equal(logout,true);
});
test('wrong vault challenge is rejected before signing',async()=>{
 const identity=await createDeviceIdentity(crypto),vaultId='ab'.repeat(16);let calls=0;
 const client=createPrivateClient({identity,vaultId,crypto,fetcher:async()=>{calls++;return Response.json(createDeviceChallenge({vaultId:'cd'.repeat(16),deviceId:identity.deviceId,crypto}));}});
 await assert.rejects(client.connect(),/Unexpected challenge/);assert.equal(calls,1);
});

test('production client rejects experimental vault and unapproved endpoints before any request',async()=>{
 const identity=await createDeviceIdentity(crypto),vaultId='ab'.repeat(16);
 let calls=0;
 const baseUrl='https://rumbo-private-sync.jose-arial.workers.dev';
 const options={identity,vaultId,crypto,mode:'production',baseUrl,fetcher:async()=>{calls++;throw Error('Unexpected request');}};
 for(const changes of [{baseUrl:undefined},{baseUrl:'https://rumbo-private-sync-experiment.jose-arial.workers.dev'},{baseUrl:'https://example.invalid'},{vaultId:'2f00d20f3309469b805214137f9fead8'}])assert.throws(()=>createPrivateClient({...options,...changes}),/Invalid production configuration/);
 assert.throws(()=>createPrivateClient({...options,mode:'synthetic'}),/Unexpected relay endpoint/);
 assert.equal(calls,0);
});
test('production authentication uses only its explicit endpoint',async()=>{
 const identity=await createDeviceIdentity(crypto),vaultId='ab'.repeat(16),baseUrl='https://rumbo-private-sync.jose-arial.workers.dev';
 const paths=[];
 const client=createPrivateClient({identity,vaultId,crypto,mode:'production',baseUrl,fetcher:async(url,init)=>{
  assert.equal(new URL(url).origin,baseUrl);assert.equal(init.redirect,'error');
  const path=new URL(url).pathname;paths.push(path);
  if(path.endsWith('/challenge'))return Response.json(createDeviceChallenge({vaultId,deviceId:identity.deviceId,crypto}));
  if(path.endsWith('/login'))return Response.json({token:'ef'.repeat(32),expiresAt:Date.now()+3600000});
  throw Error('Unexpected path');
 }});
 await client.connect();assert.deepEqual(paths,['/private/challenge','/private/login']);
});
