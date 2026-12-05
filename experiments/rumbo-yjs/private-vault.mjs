import {createVault,linkVault} from './vault-link.mjs';
// Private recovery credential for isolated experiments, not production pairing.
// Never persist or transmit the recovery code to the relay.
export function generateRecoveryCode(crypto=globalThis.crypto){
 const bytes=crypto.getRandomValues(new Uint8Array(32));
 try{return 'R1-'+Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');}
 finally{bytes.fill(0);}
}
function check(code){
 if(typeof code!=='string'||!/^R1-[0-9a-f]{64}$/.test(code))throw Error('Invalid recovery code');
 return code;
}
export async function createPrivateVault({crypto=globalThis.crypto}={}){
 const recoveryCode=generateRecoveryCode(crypto);
 const {manifest,key}=await createVault({secret:recoveryCode,crypto});
 return {recoveryCode,manifest,key};
}
export async function unlockPrivateVault({manifest,expectedVaultId,recoveryCode,crypto=globalThis.crypto}){
 return linkVault({manifest,expectedVaultId,secret:check(recoveryCode),crypto});
}
