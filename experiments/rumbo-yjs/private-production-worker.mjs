import {DurableObject} from 'cloudflare:workers';
import {privateGateway,privateObjectHandler} from './private-worker-core.mjs';
// Dedicated production binding; never accepts a synthetic configuration.
export class RumboPrivateProductionRelay extends DurableObject {
 constructor(ctx,env){super(ctx,env);this.handle=privateObjectHandler(ctx.storage,env.PRIVATE_ENABLED==='production'?env:{});}
 async fetch(request){return this.handle(request);}
}
export default {fetch(request,env){return privateGateway(request,env.PRIVATE_ENABLED==='production'?env:{});}};
