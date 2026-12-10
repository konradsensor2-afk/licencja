import { createClient } from "jsr:@supabase/supabase-js@2";
const enc=new TextEncoder();
const marker="vat_exempt_checkout";
const allowed=["checkout.session.completed","checkout.session.async_payment_succeeded","invoice.paid","invoice.payment_failed","customer.subscription.updated","customer.subscription.deleted"];
function checkPlan(m:any){
 const slug=String(m?.cctvg_slug??""),kind=String(m?.cctvg_kind??"subscription"),days=Number(m?.cctvg_days);
 if(m?.cctvg_test!==marker)return null;
 if(!/^[a-z0-9-]{1,80}$/.test(slug)||!((kind==="lifetime"&&days===0)||(["license","subscription"].includes(kind)&&[30,60,90,120,365].includes(days))))throw Error("Invalid plan");
 return {slug,kind,days};
}
Deno.serve(async(req)=>{
 if(req.method!=="POST")return new Response("POST only",{status:405});
 
 try{
 const raw=await req.text();if(raw.length>1048576)return new Response("Too large",{status:413});
 const sig=req.headers.get("stripe-signature")||"";
 if(!sig||sig.length>4096)return new Response("Invalid signature",{status:400});
 const check=await fetch("https://konradszewcctvg.org/api/cctvg-sandbox-signature",{method:"POST",headers:{"content-type":"text/plain; charset=utf-8","stripe-signature":sig},body:raw,redirect:"error",signal:AbortSignal.timeout(8000)});
 if(check.status!==200)return new Response("Signature verification failed",{status:check.status===403?400:503});
 const verified=await check.json();if(verified?.verified!==true)return new Response("Invalid signature",{status:400});
 const e=JSON.parse(raw);if(e.livemode!==false||!allowed.includes(e.type))return new Response("Ignored");
 const x=e.data.object;
 const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
 const rpc=async(name:string,args:any)=>{const {data,error}=await db.rpc(name,args);if(error)throw Error("Database rejected event");return data;};
 const paid=async(ref:string,receipt:string,plan:any,amount:number,end:string|null)=>rpc("cctvg_sandbox_billing_paid",{p_reference:ref,p_receipt:receipt,p_slug:plan.slug,p_kind:plan.kind,p_days:plan.days,p_amount:amount,p_period_end:end});
 if(e.type.startsWith("checkout.session.")){
  const plan=checkPlan(x.metadata);if(!plan||plan.kind==="subscription"||x.mode!=="payment"||x.payment_status!=="paid")return new Response("Ignored");
  if(x.currency!=="pln"||x.total_details?.amount_tax!==0||!Number.isSafeInteger(x.amount_total)||x.amount_total<=0)throw Error("Invalid checkout");
  await paid(x.id,x.id,plan,x.amount_total,null);
 }else if(e.type.startsWith("invoice.")){
  const subid=x.parent?.subscription_details?.subscription??x.subscription;
  if(typeof subid!=="string"||!/^sub_[a-zA-Z0-9_]+$/.test(subid))return new Response("Ignored");
  const plan=checkPlan(x.parent?.subscription_details?.metadata??x.subscription_details?.metadata);if(!plan||plan.kind!=="subscription")return new Response("Ignored");
  if(e.type==="invoice.payment_failed"){
   await rpc("cctvg_sandbox_billing_status",{p_reference:subid,p_status:"past_due"});return new Response("OK");
  }
  if(x.status!=="paid"||x.currency!=="pln"||!["subscription_create","subscription_cycle"].includes(x.billing_reason))return new Response("Ignored");
  const lines=x.lines?.data;if(x.lines?.has_more||!Array.isArray(lines)||lines.length!==1)throw Error("Invoice requires review");
  const line=lines[0];
  if(line.quantity!==1||line.proration||line.parent?.subscription_item_details?.proration||!Number.isSafeInteger(line.amount)||line.amount<=0||x.amount_paid!==line.amount||!Number.isSafeInteger(line.period?.end)||!Number.isSafeInteger(line.period?.start)||line.period.end-line.period.start!==plan.days*86400)throw Error("Invoice mismatch");
  await paid(subid,x.id,plan,line.amount,new Date(line.period.end*1000).toISOString());
 }else{
  const plan=checkPlan(x.metadata);if(!plan||plan.kind!=="subscription")return new Response("Ignored");
  await rpc("cctvg_sandbox_billing_status",{p_reference:x.id,p_status:x.status});
 }
 return new Response("OK");
 }catch{ return new Response("Sandbox processing error",{status:500});}
});