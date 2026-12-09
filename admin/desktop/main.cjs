const {app,BrowserWindow,session,shell}=require('electron');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
let server;
app.whenReady().then(()=>{
 const root=path.join(__dirname,'..','dist');
 const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png'};
 server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://127.0.0.1:5173');
  if(req.method!=='GET'||req.headers.host!=='127.0.0.1:5173'){res.writeHead(403);return res.end();}
  const file=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
  if(!file.startsWith(root+path.sep)){res.writeHead(403);return res.end();}
  fs.readFile(file,(err,data)=>{if(err){res.writeHead(404);return res.end();}res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','X-Content-Type-Options':'nosniff'});res.end(data);});
 });
 server.on('error',()=>{require('electron').dialog.showErrorBox('CCTVG','Port 5173 jest zajęty. Zamknij inne aplikacje i uruchom ponownie.');app.quit();});
 server.listen(5173,'127.0.0.1',()=>{
  const win=new BrowserWindow({width:1280,height:800,title:'CCTVG Licencja Manager',webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,preload:path.join(__dirname,"preload.cjs")}});
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',(e,url)=>{if(new URL(url).origin!=='http://127.0.0.1:5173')e.preventDefault();});
  session.defaultSession.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
  require('./generator.cjs').register(win);
  win.loadURL('http://127.0.0.1:5173/');win.maximize();
 });
});
app.on('window-all-closed',()=>{server?.close();app.quit();});
