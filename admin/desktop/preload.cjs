const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('cctvgDesktop',{generateInstaller:(opts)=>ipcRenderer.invoke('cctvg:generate',opts)});
