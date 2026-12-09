const {app,BrowserWindow,session,shell}=require('electron');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
let server;
if(!app.requestSingleInstanceLock()){app.quit();}
app.on('second-instance',()=>{const win=BrowserWindow.getAllWindows()[0];if(win){if(win.isMinimized())win.restore();win.focus();}});
app.whenReady().then(()=>{
 const root=path.join(__dirname,'..','dist');
 const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png'};
 server=http.createServer((req,res)=>{
  let u,pathname;try{u=new URL(req.url,'http://127.0.0.1:5173');pathname=decodeURIComponent(u.pathname);}catch{res.writeHead(400);return res.end();}
  if(req.method!=='GET'||req.headers.host!=='127.0.0.1:5173'){res.writeHead(403);return res.end();}
  const file=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':pathname));
  if(!file.startsWith(root+path.sep)){res.writeHead(403);return res.end();}
  fs.readFile(file,(err,data)=>{if(err){res.writeHead(404);return res.end();}res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://kssagkxicloqifejauvf.supabase.co wss://kssagkxicloqifejauvf.supabase.co; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",'Referrer-Policy':'no-referrer','Cache-Control':'no-store'});res.end(data);});
 });
 server.on('error',()=>{require('electron').dialog.showErrorBox('CCTVG','Port 5173 jest zajęty. Zamknij inne aplikacje i uruchom ponownie.');app.quit();});
 server.listen(5173,'127.0.0.1',()=>{
  const win=new BrowserWindow({width:1280,height:800,title:'CCTVG Licencja Manager',autoHideMenuBar:true,backgroundColor:'#080d0a',minWidth:900,minHeight:620,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,devTools:false,preload:path.join(__dirname,"preload.cjs")}});
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',(e,url)=>{if(new URL(url).origin!=='http://127.0.0.1:5173')e.preventDefault();});
  win.webContents.on('will-attach-webview',e=>e.preventDefault());
  session.defaultSession.setPermissionCheckHandler(()=>false);
  session.defaultSession.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
  require('./generator.cjs').register(win);
  win.loadURL('http://127.0.0.1:5173/');win.maximize();
 });
});
app.on('window-all-closed',()=>{server?.close();app.quit();});
