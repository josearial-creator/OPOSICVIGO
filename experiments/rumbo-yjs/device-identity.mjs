// Experimental proof of device possession. Not a server authorization policy.
const enc=new TextEncoder();
const hex=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
const valid=(s,n)=>typeof s==='string'&&s.length===n&&/^[a-f0-9]+$/.test(s);
export async function createDeviceIdentity(crypto=globalThis.crypto){
 const {privateKey,publicKey}=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
 const publicJwk=await crypto.subtle.exportKey('jwk',publicKey);
 const deviceId=await fingerprint(publicJwk,crypto);
 return {deviceId,publicJwk,privateKey};
}
async function fingerprint(jwk,crypto){
 if(jwk?.kty!=='EC'||jwk.crv!=='P-256'||typeof jwk.x!=='string'||typeof jwk.y!=='string'||'d' in jwk)throw Error('Invalid public device key');
 const key=await crypto.subtle.importKey('jwk',jwk,{name:'ECDSA',namedCurve:'P-256'},true,['verify']);
 const raw=await crypto.subtle.exportKey('raw',key);
 return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)));
}
function message({vaultId,deviceId,nonce}){
 if(!valid(vaultId,32)||!valid(deviceId,64)||!valid(nonce,64))throw Error('Invalid challenge');
 return enc.encode(JSON.stringify(['rumbo:synthetic:device-proof:v1',vaultId,deviceId,nonce]));
}
export function createDeviceChallenge({vaultId,deviceId,crypto=globalThis.crypto}){
 const challenge={vaultId,deviceId,nonce:hex(crypto.getRandomValues(new Uint8Array(32)))};
 message(challenge);return challenge;
}
export async function signDeviceChallenge({identity,challenge,crypto=globalThis.crypto}){
 if(identity.deviceId!==challenge.deviceId||identity.privateKey?.extractable!==false)throw Error('Unexpected device');
 return new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},identity.privateKey,message(challenge)));
}
export async function verifyDeviceChallenge({challenge,publicJwk,signature,crypto=globalThis.crypto}){
 if(!(signature instanceof Uint8Array)||signature.length!==64)return false;
 if(await fingerprint(publicJwk,crypto)!==challenge.deviceId)return false;
 const key=await crypto.subtle.importKey('jwk',publicJwk,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
 return crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,signature,message(challenge));
}
