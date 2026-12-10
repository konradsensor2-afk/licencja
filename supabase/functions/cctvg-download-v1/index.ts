import { createClient } from "jsr:@supabase/supabase-js@2";
const origins=["https://konradszewcctvg.org","https://www.konradszewctvg.pl","https://konradszewctvg.vercel.app"];
Deno.serve(async(req)=>{
 const origin=req.headers.get("origin")||"";
 const headers={"Access-Control-Allow-Origin":origins.includes(origin)?origin:origins[0],"Vary":"Origin","Access-Control-Allow-Headers":"content-type,apikey,authorization","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store"};
 const reply=(body:unknown,status=200)=>Response.json(body,{status,headers});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return reply({ok:false,error:"POST only"},405);
 if(origin&&!origins.includes(origin))return reply({ok:false,error:"Niedozwolone źródło"},403);
 try{
 const raw=await req.text();if(raw.length>4096)return reply({ok:false,error:"Nieprawidłowe dane"},400);
 const body=JSON.parse(raw);
 if(typeof body.key!=="string"||body.key.length<8||body.key.length>160||typeof body.product!=="string"||! /^[a-z0-9-]{1,80}$/.test(body.product))return reply({ok:false,error:"Wpisz poprawny CD KEY i wybierz program"},400);
 const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(body.key.trim().toUpperCase()));
 const keyHash=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
 const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
 const {data:path,error}=await db.rpc("cctvg_installer_access_v1",{p_slug:body.product,p_key_hash:keyHash});
 if(error)throw Error("Lookup error");
 if(!path)return reply({ok:false,error:"Brak aktywnej licencji lub instalator niedostępny"},403);
 const {data,error:storageError}=await db.storage.from("license-installers").createSignedUrl(path,900,{download:true});
 if(storageError||!data?.signedUrl)return reply({ok:false,error:"Instalator niedostępny. Skontaktuj się z CCTVG."},404);
 return reply({ok:true,url:data.signedUrl,expires_in:900});
 }catch{return reply({ok:false,error:"Błąd serwera pobierania"},500);}
});