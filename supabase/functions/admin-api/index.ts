import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS"};
function secretKey(){const raw=Deno.env.get("SUPABASE_SECRET_KEYS");if(raw){try{return JSON.parse(raw).default as string;}catch{}}return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??"";}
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
  if(action==="create_key"){const {data,error}=await db.rpc("license_admin_create_key",{p_program_id:body.program_id,p_duration_days:body.duration_days===null?null:Number(body.duration_days),p_max_devices:body.max_devices===null?null:Number(body.max_devices)});if(error)throw error;return Response.json(data,{headers:cors});}
  if(action==="create_upload_url"){
   const programId=String(body.program_id??""),fileName=String(body.file_name??"installer.exe").replace(/[^a-zA-Z0-9._-]/g,"_");
   if(!programId||!fileName.toLowerCase().endsWith(".exe"))return Response.json({error:"Wybierz plik EXE i program."},{status:400,headers:cors});
   const path=programId+"/"+crypto.randomUUID()+"-"+fileName;const {data,error}=await db.storage.from("license-installers").createSignedUploadUrl(path);if(error)throw error;
   return Response.json({path,token:data.token,signedUrl:data.signedUrl},{headers:cors});
  }
  if(action==="finish_upload"){const {data,error}=await db.rpc("license_admin_set_installer",{p_program_id:body.program_id,p_storage_path:body.path});if(error)throw error;return Response.json(data,{headers:cors});}
  if(action==="create_download_url"){
   const path=String(body.path??"");if(!path||path.startsWith("/")||path.includes(".."))return Response.json({error:"Nieprawidłowa ścieżka pliku."},{status:400,headers:cors});
   const {data,error}=await db.storage.from("license-installers").createSignedUrl(path,3600);if(error)throw error;
   return Response.json({signedUrl:data.signedUrl,expiresIn:3600},{headers:cors});
  }
  return Response.json({error:"Nieznana operacja."},{status:400,headers:cors});
 }catch(e){console.error(e);return Response.json({error:e instanceof Error?e.message:"Błąd serwera."},{status:500,headers:cors});}
});