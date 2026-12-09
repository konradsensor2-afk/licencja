import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { createHash } from "node:crypto";
const cors={ "Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods":"POST, OPTIONS" };
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS") return new Response("ok",{headers:cors});
 if(req.method!=="POST") return Response.json({valid:false,message:"Method not allowed"},{status:405,headers:cors});
 try{
  const {license_key,product_code,device_id}=await req.json();
  if(typeof license_key!=="string"||typeof product_code!=="string"||typeof device_id!=="string"||license_key.length>160||device_id.length>256) return Response.json({valid:false,message:"Nieprawidłowe dane."},{status:400,headers:cors});
  const url=Deno.env.get("SUPABASE_URL")!, service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const db=createClient(url,service);
  const hash=createHash("sha256").update(license_key.trim()).digest("hex");
  const {data:program}=await db.schema("licencje").from("programs").select("id,device_limit").eq("product_code",product_code).maybeSingle();
  if(!program) return Response.json({valid:false,message:"Nie znaleziono programu."},{status:404,headers:cors});
  const {data:key}=await db.schema("licencje").from("cd_keys").select("id,status,expires_at").eq("program_id",program.id).eq("key_hash",hash).maybeSingle();
  if(!key||key.status!=="active"||(key.expires_at&&new Date(key.expires_at)<new Date())) return Response.json({valid:false,message:"Klucz jest nieprawidłowy lub wygasł."},{status:403,headers:cors});
  const {data:license}=await db.schema("licencje").from("licenses").select("id,status,expires_at").eq("cd_key_id",key.id).maybeSingle();
  if(!license||license.status!=="active"||(license.expires_at&&new Date(license.expires_at)<new Date())) return Response.json({valid:false,message:"Licencja nie jest aktywna."},{status:403,headers:cors});
  const {data:devices}=await db.schema("licencje").from("devices").select("id,device_hash").eq("license_id",license.id);
  const known=(devices??[]).find(d=>d.device_hash===device_id);
  if(!known&&(devices??[]).length>=program.device_limit) return Response.json({valid:false,message:"Osiągnięto limit urządzeń."},{status:403,headers:cors});
  if(known) await db.schema("licencje").from("devices").update({last_seen_at:new Date().toISOString()}).eq("id",known.id);
  else await db.schema("licencje").from("devices").insert({license_id:license.id,device_hash:device_id});
  await db.schema("licencje").from("activation_logs").insert({license_id:license.id,device_hash:device_id,outcome:"success"});
  return Response.json({valid:true,message:"Licencja aktywna."},{headers:cors});
 }catch(e){console.error(e);return Response.json({valid:false,message:"Błąd serwera."},{status:500,headers:cors});}
});