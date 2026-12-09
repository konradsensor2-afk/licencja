const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {spawn}=require('node:child_process');
const {createHash}=require('node:crypto');
const {app,dialog,ipcMain}=require('electron');
let busy=false;
function run(exe,args,cwd){return new Promise((resolve,reject)=>{let logs='';const p=spawn(exe,args,{cwd,windowsHide:true,shell:false});p.stdout.on('data',d=>logs=(logs+d).slice(-6000));p.stderr.on('data',d=>logs=(logs+d).slice(-6000));p.on('error',e=>reject(new Error('Brak .NET 8 SDK lub błąd uruchomienia: '+e.message)));p.on('close',code=>code===0?resolve():reject(new Error('Kompilacja nieudana: '+logs)));});}
function register(win){
 ipcMain.handle('cctvg:generate',async(event,opts)=>{
  if(event.sender!==win.webContents||event.senderFrame?.url!=='http://127.0.0.1:5173/')throw Error('Niedozwolone źródło.');
  if(busy)throw Error('Trwa już generowanie.');
  if(!opts||typeof opts.slug!=='string'||!/^[a-z0-9-]{1,80}$/.test(opts.slug)||typeof opts.name!=='string'||!opts.name.trim()||opts.name.length>120)throw Error('Nieprawidłowy program.');
  if(typeof opts.token!=='string'||opts.token.length>12000)throw Error('Brak sesji administratora.');
  busy=true;let tmp;
  try{
   const auth=await fetch('https://kssagkxicloqifejauvf.supabase.co/functions/v1/admin-api',{method:'POST',headers:{Authorization:'Bearer '+opts.token,'Content-Type':'application/json'},body:JSON.stringify({action:'dashboard'}),signal:AbortSignal.timeout(15000)});
   if(!auth.ok)throw Error('Nie potwierdzono uprawnień administratora.');
   const data=await auth.json();
   if(!Array.isArray(data.program_list)||!data.program_list.some(p=>p.slug===opts.slug&&p.name===opts.name&&p.is_active))throw Error('Program nie istnieje lub jest wyłączony.');
   const input=await dialog.showOpenDialog(win,{title:'Wybierz program',properties:['openFile'],filters:[{name:'Program',extensions:['html','zip','exe']}]});
   if(input.canceled)return {canceled:true};
   const file=input.filePaths[0],ext=path.extname(file).toLowerCase();
   if(!['.html','.zip','.exe'].includes(ext))throw Error('Nieobsługiwany plik.');
   const stat=await fs.stat(file);if(!stat.isFile()||stat.size===0)throw Error('Wybierz prawidłowy plik.');
   if(stat.size>200*1024*1024)throw Error('Limit pliku: 200 MB.');
   const icon=await dialog.showOpenDialog(win,{title:'Opcjonalna ikona ICO — Anuluj, aby pominąć',properties:['openFile'],filters:[{name:'Ikona',extensions:['ico']}]});
   const output=await dialog.showSaveDialog(win,{title:'Zapisz aktywator EXE',defaultPath:opts.slug+'-Setup-x86.exe',filters:[{name:'EXE',extensions:['exe']}]});
   if(output.canceled)return {canceled:true};
   if(path.resolve(output.filePath).toLowerCase()===path.resolve(file).toLowerCase())throw Error('Nie można nadpisać źródła.');
   tmp=await fs.mkdtemp(path.join(os.tmpdir(),'cctvg-build-'));
   const template=path.join(process.resourcesPath,'generator-template');
   await fs.cp(template,tmp,{recursive:true});
   const project=path.join(tmp,'LicenseManager.Installer.csproj');
   let xml=await fs.readFile(project,'utf8');
   xml=xml.replace('Magazyn_i_Wysylka.html','payload.bin').replace('cctvg.magazyn.html','cctvg.payload');
   if(!icon.canceled){if((await fs.stat(icon.filePaths[0])).size>2*1024*1024)throw Error('Ikona przekracza 2 MB.');await fs.copyFile(icon.filePaths[0],path.join(tmp,'custom.ico'));xml=xml.replace('</PropertyGroup>','<ApplicationIcon>custom.ico</ApplicationIcon></PropertyGroup>');}
   await fs.writeFile(project,xml);
   await fs.copyFile(file,path.join(tmp,'payload.bin'));
   await fs.writeFile(path.join(tmp,'appsettings.json'),JSON.stringify({ApiUrl:'https://kssagkxicloqifejauvf.supabase.co/functions/v1/validate-license',ProductCode:opts.slug,ProductName:opts.name,PayloadType:ext.slice(1)}));
   await run('dotnet',['publish',project,'-c','Release','-r','win-x86','--self-contained','true','-o',path.join(tmp,'published')],tmp);
   await fs.copyFile(path.join(tmp,'published','CCTVG.Licencja.exe'),output.filePath);
   const sha256=createHash('sha256').update(await fs.readFile(output.filePath)).digest('hex');
   await fs.writeFile(output.filePath+'.sha256',sha256+'  '+path.basename(output.filePath)+'\n');
   return {ok:true,path:output.filePath,sha256};
  }finally{busy=false;if(tmp)await fs.rm(tmp,{recursive:true,force:true}).catch(()=>{});}
 });
}
module.exports={register};
