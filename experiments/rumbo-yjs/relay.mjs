// Experimental only. No production bindings or deployment.
import {DurableObject} from 'cloudflare:workers';
import {initialize,handle,authorized} from './relay-core.mjs';
export class RumboExperimentalRelay extends DurableObject {
 constructor(ctx,env){super(ctx,env);this.sql=ctx.storage.sql;this.env=env;initialize(this.sql);}
 async fetch(request){if(!await authorized(request,this.env.EXPERIMENTAL_RELAY_TOKEN))return new Response(null,{status:401});return handle(request,this.sql);}
}
// Public entry point remains deliberately disabled.
export default {fetch(){return new Response('Experimental relay disabled',{status:503});}};
