import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS"};
function secretKey(){const raw=Deno.env.get("SUPABASE_SECRET_KEYS");if(raw){try{return JSON.parse(raw).default as string;}catch{}}return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??"";}
async function sha256(value:string){const bytes=new TextEncoder().encode(value.trim().toUpperCase());const hash=await crypto.subtle.digest("SHA-256",bytes);return [...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,"0")).join("");}
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return Response.json({valid:false,message:"Method not allowed"},{status:405,headers:cors});
 try{
  const url=Deno.env.get("SUPABASE_URL")??"",key=secretKey();if(!url||!key)throw new Error("Missing Supabase service key");
  const body=await req.json();const licenseKey=body.license_key;const productCode=body.product_code;const deviceId=body.device_id;
  if(typeof licenseKey!=="string"||licenseKey.length<8||licenseKey.length>160||typeof productCode!=="string"||productCode.length>100||typeof deviceId!=="string"||deviceId.length<16||deviceId.length>256)return Response.json({valid:false,message:"Nieprawidłowe dane aktywacji."},{status:400,headers:cors});
  const db=createClient(url,key);const keyHash=await sha256(licenseKey);const deviceHash=await sha256(deviceId);
  const {data,error}=await db.rpc("license_activate",{p_key_hash:keyHash,p_product_code:productCode,p_device_hash:deviceHash,p_device_name:String(body.device_name??"").slice(0,120)});
  if(error)throw error;
  return Response.json(data,{status:data?.valid?200:403,headers:cors});
 }catch(e){console.error(e);return Response.json({valid:false,message:"Błąd serwera aktywacji."},{status:500,headers:cors});}
});