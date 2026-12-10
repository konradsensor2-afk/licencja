import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS"};
function secretKey(){const raw=Deno.env.get("SUPABASE_SECRET_KEYS");if(raw){try{return JSON.parse(raw).default as string;}catch{}}return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??"";}
const BRAND="CCTVG Szewc Konrad";
const CONTACT_EMAIL="Konradszewcctvg@gmail.com";
const SMTP_EMAIL="konradsensor2@gmail.com";
const PHONE="731 263 588";
async function sendKeyEmail(to:string,name:string,key:string,program:string,days:number|null){
 const password=(Deno.env.get("GMAIL_APP_PASSWORD")??"").replace(/\s/g,"");if(!password)return {sent:false,error:"Brak konfiguracji GMAIL_APP_PASSWORD"};
 const safe=(s:string)=>s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
 const html=`<div style="font-family:Arial,sans-serif;color:#17202a;max-width:600px;margin:auto"><h2 style="color:#168b20">CCTVG — Twój klucz aktywacyjny</h2><p>Dzień dobry ${safe(name)},</p><p>Przygotowaliśmy klucz do programu <b>${safe(program)}</b>.</p><div style="padding:18px;background:#101820;color:#39ff14;font-size:22px;font-weight:bold;letter-spacing:2px;text-align:center;border-radius:8px">${safe(key)}</div><p>Wpisz klucz w oknie aktywacji programu. Licencja: ${days===null?"bezterminowa":days+" dni"}.</p><hr/><p><b>${BRAND}</b><br/>Serwis<br/>Telefon: ${PHONE}<br/>E-mail: ${CONTACT_EMAIL}</p></div>`;
 const nodemailer=(await import("npm:nodemailer@9.0.0")).default;
 const transport=nodemailer.createTransport({host:"smtp.gmail.com",port:465,secure:true,auth:{user:SMTP_EMAIL,pass:password},connectionTimeout:10000,greetingTimeout:10000,socketTimeout:20000});
 try{const info=await transport.sendMail({from:{name:BRAND,address:SMTP_EMAIL},to,subject:`CCTVG — klucz aktywacyjny do ${program}`,html});return {sent:info.accepted.length>0,id:info.messageId};}catch(e){const code=(e as {code?:string}).code??"SMTP_ERROR";return {sent:false,error:"Gmail SMTP: "+code};}finally{transport.close();}
}

// Test-only Stripe catalog synchronization. No live keys or live payments.
async function stripeCatalog(slug:string,name:string,amount:number,trial:number){
 const key=Deno.env.get("STRIPE_TEST_SECRET_KEY")??"";
 if(!/^(sk|rk)_test_/.test(key))throw new Error("Skonfiguruj STRIPE_TEST_SECRET_KEY w Supabase (tryb testowy).");
 if(!/^[a-z0-9-]{1,80}$/.test(slug)||!name.trim()||!Number.isSafeInteger(amount)||amount<100||amount>10000000||!Number.isInteger(trial)||trial<0||trial>365)throw new Error("Nieprawidłowe parametry abonamentu.");
 const product="cctvg_"+slug;
 async function stripe(path:string,params?:Record<string,string>,idem?:string){
  const headers:Record<string,string>={Authorization:"Bearer "+key,"Stripe-Version":"2026-11-18.endive"};
  if(params)headers["Content-Type"]="application/x-www-form-urlencoded";
  if(idem)headers["Idempotency-Key"]=idem;
  const r=await fetch("https://api.stripe.com/v1/"+path,{method:params?"POST":"GET",headers,body:params?new URLSearchParams(params):undefined});
  const v=await r.json();if(!r.ok)throw new Error("Stripe: "+(v.error?.code??"request_failed"));
  if(v.livemode===true)throw new Error("Odrzucono obiekt LIVE");
  return v;
 }
 let p;
 try{p=await stripe("products/"+product);}catch(e){if(!(e instanceof Error)||e.message!=="Stripe: resource_missing")throw e;p=await stripe("products",{id:product,name,"metadata[cctvg_slug]":slug},"cctvg-product-"+slug);}
 if(p.metadata?.cctvg_slug!==slug)throw new Error("Konflikt identyfikatora produktu Stripe.");
 const lookup="cctvg_"+slug+"_"+amount+"_pln_month";
 const found=await stripe("prices?"+new URLSearchParams({"lookup_keys[0]":lookup,active:"true",limit:"1"}));
 let price=found.data?.[0];
 if(!price)price=await stripe("prices",{product,currency:"pln",unit_amount:String(amount),"recurring[interval]":"month",lookup_key:lookup},"cctvg-price-"+lookup);
 if(price.product!==product||price.unit_amount!==amount||price.currency!=="pln"||price.recurring?.interval!=="month")throw new Error("Niezgodna cena Stripe.");
 const link=await stripe("payment_links",{"line_items[0][price]":price.id,"line_items[0][quantity]":"1","metadata[cctvg_slug]":slug,"subscription_data[metadata][cctvg_slug]":slug,...(trial?{"subscription_data[trial_period_days]":String(trial)}:{})},"cctvg-link-"+price.id+"-"+trial);
 return {product_id:p.id,price_id:price.id,payment_url:link.url,mode:"test"};
}

Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return Response.json({error:"Method not allowed"},{status:405,headers:cors});
 try{
  const url=Deno.env.get("SUPABASE_URL")??"",serviceKey=secretKey();
  const publishable=(()=>{const raw=Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");if(raw){try{return JSON.parse(raw).default as string;}catch{}}return Deno.env.get("SUPABASE_ANON_KEY")??"";})();
  if(!url||!serviceKey||!publishable)throw new Error("Missing Supabase environment");
  const authHeader=req.headers.get("Authorization")??"";
  if(!authHeader.startsWith("Bearer "))return Response.json({error:"Zaloguj się."},{status:401,headers:cors});
  const authClient=createClient(url,publishable,{global:{headers:{Authorization:authHeader}}});
  const {data:{user},error:userError}=await authClient.auth.getUser();
  if(userError||!user?.email)return Response.json({error:"Sesja jest nieważna."},{status:401,headers:cors});
  const db=createClient(url,serviceKey);
  const {data:isAdmin,error:adminError}=await db.rpc("license_admin_check",{p_email:user.email});
  if(adminError||!isAdmin)return Response.json({error:"Brak uprawnień administratora."},{status:403,headers:cors});
  const body=await req.json(),action=String(body.action??"");
  if(action==="dashboard"){const {data,error}=await db.rpc("license_admin_dashboard");if(error)throw error;return Response.json(data,{headers:cors});}
  if(action==="create_program"){const {data,error}=await db.rpc("license_admin_create_program",{p_name:body.name,p_slug:body.slug,p_description:body.description??"",p_max_devices:Number(body.max_devices??1)});if(error)throw error;return Response.json(data,{headers:cors});}
  if(action==="stripe_sync"){
   const {data:program,error}=await db.schema("licencje").from("programs").select("slug,name").eq("id",String(body.program_id??"")).single();
   if(error||!program)throw new Error("Program nie istnieje.");
   const result=await stripeCatalog(program.slug,program.name,Number(body.amount_minor),Number(body.trial_days??0));
   return Response.json(result,{headers:cors});
  }
  if(action==="manage_key"){
   const op=String(body.operation??"");
   if(!["edit","revoke","restore"].includes(op)||!(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(body.id??""))))return Response.json({error:"Nieprawidłowa operacja"},{status:400,headers:cors});
   const email=String(body.customer_email??"").trim();
   if(op==="edit"&&email&&!/^\S+@\S+\.\S+$/.test(email))return Response.json({error:"Nieprawidłowy e-mail"},{status:400,headers:cors});
   const {data,error}=await db.rpc("license_admin_edit_key",{p_id:body.id,p_action:op,p_name:body.customer_name??null,p_email:email,p_days:body.duration_days??null,p_devices:body.max_devices??null});if(error)throw error;
   return Response.json(data,{headers:cors});
  }
  if(action==="stripe_test_checkout"){
   const id=String(body.program_id??""),kind=String(body.kind??""),days=Number(body.days);
   if(!((["license","subscription"].includes(kind)&&[30,60,90,120,365].includes(days))||(kind==="lifetime"&&days===0)))return Response.json({error:"Nieprawidłowa oferta"},{status:400,headers:cors});
   const {data:program,error:pe}=await db.schema("licencje").from("programs").select("id,slug,name,is_active").eq("id",id).single();
   if(pe||!program?.is_active)throw Error("Program nieaktywny");
   const {data:offer,error:oe}=await db.schema("licencje").from("shop_offers").select("amount_minor").eq("program_id",id).eq("kind",kind).eq("days",days).single();
   if(oe||!offer||!Number.isSafeInteger(offer.amount_minor)||offer.amount_minor<=0)throw Error("Brak zapisanej oferty");
   const key=Deno.env.get("STRIPE_TEST_SECRET_KEY")??"";
   if(!/^(sk|rk)_test_/.test(key))throw Error("Brak testowego klucza Stripe w Supabase");
   const params=new URLSearchParams({"mode":kind==="subscription"?"subscription":"payment","automatic_tax[enabled]":"false","adaptive_pricing[enabled]":"false",locale:"pl","line_items[0][quantity]":"1","line_items[0][price_data][currency]":"pln","line_items[0][price_data][unit_amount]":String(offer.amount_minor),"line_items[0][price_data][product_data][name]":"TEST – "+program.name+" – "+(days?days+" dni":"bezterminowo"),success_url:"https://konradszewcctvg.org/?test=success#sklep",cancel_url:"https://konradszewcctvg.org/?test=cancel#sklep"});
   const meta={cctvg_test:"vat_exempt_checkout",cctvg_slug:program.slug,cctvg_kind:kind,cctvg_days:String(days)};
   for(const [k,v] of Object.entries(meta)){params.set("metadata["+k+"]",String(v));if(kind==="subscription")params.set("subscription_data[metadata]["+k+"]",String(v));}
   if(kind==="subscription"){params.set("line_items[0][price_data][recurring][interval]","day");params.set("line_items[0][price_data][recurring][interval_count]",String(days));}
   const response=await fetch("https://api.stripe.com/v1/checkout/sessions",{method:"POST",headers:{Authorization:"Bearer "+key,"Stripe-Version":"2025-03-31.basil","Content-Type":"application/x-www-form-urlencoded"},body:params});
   const checkout=await response.json();if(!response.ok||checkout.livemode!==false||checkout.amount_total!==offer.amount_minor||checkout.total_details?.amount_tax!==0||typeof checkout.url!=="string"||new URL(checkout.url).hostname!=="checkout.stripe.com")throw Error("Stripe TEST: niezgodna sesja");
   return Response.json({payment_url:checkout.url,mode:"test",amount_minor:offer.amount_minor},{headers:cors});
  }
  if(action==="shop_offers"){
   const {data,error}=await db.schema("licencje").from("shop_offers").select("program_id,kind,days,amount_minor,updated_at");if(error)throw error;
   return Response.json(data,{headers:cors});
  }
  if(action==="save_shop_offer"){
   const id=String(body.program_id??""),kind=String(body.kind??""),days=Number(body.days),amount=body.amount_minor;
   if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)||!((["license","subscription"].includes(kind)&&[30,60,90,120,365].includes(days))||(kind==="lifetime"&&days===0))||(amount!==null&&(!Number.isSafeInteger(amount)||amount<100||amount>10000000)))return Response.json({error:"Nieprawidłowa oferta"},{status:400,headers:cors});
   const table=db.schema("licencje").from("shop_offers");
   const result=amount===null?await table.delete().eq("program_id",id).eq("kind",kind).eq("days",days):await table.upsert({program_id:id,kind,days,amount_minor:amount,updated_at:new Date().toISOString()},{onConflict:"program_id,kind,days"});
   if(result.error)throw result.error;
   return Response.json({ok:true},{headers:cors});
  }
  if(action==="create_key"){
   const email=String(body.customer_email??"").trim().toLowerCase(),name=String(body.customer_name??"").trim();
   if(!name)throw new Error("Podaj nazwę klienta.");if(email&&!/^\S+@\S+\.\S+$/.test(email))throw new Error("Podaj poprawny adres e-mail.");
   const {data:keyData,error:keyError}=await db.rpc("license_admin_create_key",{p_program_id:body.program_id,p_duration_days:body.duration_days===null?null:Number(body.duration_days),p_max_devices:body.max_devices===null?null:Number(body.max_devices)});
   if(keyError)throw keyError;
   const {data:program,error:programError}=await db.schema("licencje").from("programs").select("name").eq("id",body.program_id).single();if(programError)throw programError;
   const {error:updateError}=await db.schema("licencje").from("cd_keys").update({customer_name:name,customer_email:email}).eq("id",keyData.id);if(updateError)throw updateError;
   let mail:{sent:boolean;error?:string}|null=null;if(email){try{mail=await sendKeyEmail(email,name,keyData.license_key,program.name,body.duration_days===null?null:Number(body.duration_days));}catch(e){mail={sent:false,error:e instanceof Error?e.message:"Błąd wysyłki"};}}
   const {error:logError}=await db.schema("licencje").from("cd_keys").update({email_status:mail?.sent?"sent":email?"failed":"not_sent",email_sent_at:mail?.sent?new Date().toISOString():null,email_error:email?(mail?.sent?null:mail?.error):null}).eq("id",keyData.id);if(logError)console.error("Email status save failed",logError);
   return Response.json({id:keyData.id,license_key:keyData.license_key,email_sent:mail?.sent??false,email_error:email?(mail?.sent?null:mail?.error):null},{headers:cors});
  }
  if(action==="create_upload_url"){
   const programId=String(body.program_id??""),fileName=String(body.file_name??"installer.exe").replace(/[^a-zA-Z0-9._-]/g,"_");
   if(! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(programId)||! /\.(exe|apk)$/i.test(fileName))return Response.json({error:"Wybierz plik EXE lub APK i program."},{status:400,headers:cors});
   const path=programId+"/"+crypto.randomUUID()+"-"+fileName;const {data,error}=await db.storage.from("license-installers").createSignedUploadUrl(path);if(error)throw error;
   return Response.json({path,token:data.token,signedUrl:data.signedUrl},{headers:cors});
  }
  if(action==="finish_upload"){const id=String(body.program_id??""),path=String(body.path??"");if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)||!path.startsWith(id+"/")||! /\.(exe|apk)$/i.test(path)||path.includes("..")||path.split("/").length!==2)return Response.json({error:"Nieprawidłowa ścieżka instalatora."},{status:400,headers:cors});const {data,error}=await db.rpc("license_admin_set_installer",{p_program_id:body.program_id,p_storage_path:body.path});if(error)throw error;return Response.json(data,{headers:cors});}
  if(action==="create_download_url"){
   const path=String(body.path??"");if(!path||path.startsWith("/")||path.includes(".."))return Response.json({error:"Nieprawidłowa ścieżka pliku."},{status:400,headers:cors});
   const {data,error}=await db.storage.from("license-installers").createSignedUrl(path,3600);if(error)throw error;
   return Response.json({signedUrl:data.signedUrl,expiresIn:3600},{headers:cors});
  }
  return Response.json({error:"Nieznana operacja."},{status:400,headers:cors});
 }catch(e){console.error(e);return Response.json({error:e instanceof Error?e.message:"Błąd serwera."},{status:500,headers:cors});}
});