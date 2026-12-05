import {DurableObject} from 'cloudflare:workers';
import {privateGateway,privateObjectHandler} from './private-worker-core.mjs';
// Separate synthetic Worker, never shares the original relay binding.
export class RumboPrivateSyntheticRelay extends DurableObject {
 constructor(ctx,env){super(ctx,env);this.handle=privateObjectHandler(ctx.storage,env);}
 async fetch(request){return this.handle(request);}
}
export default {fetch:privateGateway};
