// Experimental only. No production bindings or deployment.
import {gateway} from './gateway.mjs';
import {DurableObject} from 'cloudflare:workers';
import {initialize,handle,authorized} from './relay-core.mjs';
export class RumboExperimentalRelay extends DurableObject {
 constructor(ctx,env){super(ctx,env);this.sql=ctx.storage.sql;this.env=env;initialize(this.sql);}
 async fetch(request){if(!await authorized(request,this.env.EXPERIMENTAL_RELAY_TOKEN))return new Response(null,{status:401});return handle(request,this.sql);}
}
// Gateway remains disabled unless explicitly configured for a separate synthetic lab.
export default {fetch:gateway};
