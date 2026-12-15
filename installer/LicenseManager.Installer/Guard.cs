using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Net.Http.Json;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Windows;
namespace LicenseManager.Installer;

// Strażnik licencji CCTVG dla programów instalowanych z pliku EXE.
// Po instalacji: kopia aktywatora trafia do %LOCALAPPDATA%\CCTVG\<produkt>\guard\CCTVG.Straznik.exe,
// klucz zapisywany jest zaszyfrowany (DPAPI, tylko dla tego użytkownika Windows),
// a skróty programu na pulpicie i w menu Start są przepinane na strażnika.
// Uruchomienie skrótu: strażnik sprawdza licencję, uruchamia program i co 5 minut sprawdza ją ponownie.
// Po dezaktywacji/wygaśnięciu licencji zamyka program. Bez internetu program działa do 72 h od ostatniego potwierdzenia.
internal sealed class GuardState {
 public string ProductCode{get;set;}="";
 public string ProductName{get;set;}="";
 public string ApiUrl{get;set;}="";
 public string KeyProtected{get;set;}="";
 public List<string> Programs{get;set;}=new();
 public DateTime LastOkUtc{get;set;}
}

internal static class Guard {
 private static readonly TimeSpan CheckEvery=TimeSpan.FromMinutes(5);
 private static readonly TimeSpan OfflineGrace=TimeSpan.FromHours(72);
 private static readonly byte[] Entropy=Encoding.UTF8.GetBytes("CCTVG-GUARD-V1");
 private static readonly HttpClient Http=new(){Timeout=TimeSpan.FromSeconds(15)};
 private enum Check{Ok,Denied,Offline}

 private static string Root(string code)=>Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"CCTVG",code,"guard");
 private static string StatePath(string code)=>Path.Combine(Root(code),"guard.json");
 private static string GuardExe(string code)=>Path.Combine(Root(code),"CCTVG.Straznik.exe");

 private static GuardState? Load(string code){try{var p=StatePath(code);return File.Exists(p)?JsonSerializer.Deserialize<GuardState>(File.ReadAllText(p)):null;}catch{return null;}}
 private static void Save(GuardState s){Directory.CreateDirectory(Root(s.ProductCode));File.WriteAllText(StatePath(s.ProductCode),JsonSerializer.Serialize(s));}

 private static (string api,string code,string name) Config(){
  using var stream=typeof(Guard).Assembly.GetManifestResourceStream("cctvg.config.json") ?? throw new InvalidOperationException("Brak konfiguracji");
  using var cfg=JsonDocument.Parse(stream);
  var api=cfg.RootElement.GetProperty("ApiUrl").GetString()??"";
  if(api!="https://kssagkxicloqifejauvf.supabase.co/functions/v1/validate-license")throw new InvalidOperationException("Nieprawidłowy serwer licencji.");
  var code=cfg.RootElement.GetProperty("ProductCode").GetString()??"";
  if(!System.Text.RegularExpressions.Regex.IsMatch(code,"^[a-z0-9-]{1,80}$"))throw new InvalidOperationException("Nieprawidłowy kod produktu.");
  return (api,code,cfg.RootElement.GetProperty("ProductName").GetString()??code);
 }

 // ---------- Instalacja strażnika (wywoływana przez aktywator po instalacji programu) ----------
 public static void Prepare(string key,string code,string name,string api){
  Directory.CreateDirectory(Root(code));
  var self=Environment.ProcessPath ?? throw new InvalidOperationException("Brak ścieżki aktywatora.");
  var exe=GuardExe(code);
  if(!string.Equals(Path.GetFullPath(self),Path.GetFullPath(exe),StringComparison.OrdinalIgnoreCase))File.Copy(self,exe,true);
  var s=Load(code)??new GuardState();
  s.ProductCode=code;s.ProductName=name;s.ApiUrl=api;
  s.KeyProtected=Convert.ToBase64String(ProtectedData.Protect(Encoding.UTF8.GetBytes(key),Entropy,DataProtectionScope.CurrentUser));
  s.LastOkUtc=DateTime.UtcNow;
  Save(s);
 }

 // Przepina skróty utworzone/zmienione od chwili rozpoczęcia instalacji. Zwraca liczbę przepiętych skrótów.
 public static int HookShortcuts(string code,DateTime sinceUtc){
  var s=Load(code) ?? throw new InvalidOperationException("Brak danych strażnika.");
  var exe=GuardExe(code);var hooked=0;
  foreach(var lnk in Shortcuts(sinceUtc)){
   try{
    var sc=Lnk(lnk);var target=Get(sc,"TargetPath");
    if(string.IsNullOrWhiteSpace(target)||!target.EndsWith(".exe",StringComparison.OrdinalIgnoreCase)||!File.Exists(target))continue;
    if(string.Equals(Path.GetFullPath(target),Path.GetFullPath(exe),StringComparison.OrdinalIgnoreCase)){hooked++;continue;}
    var file=Path.GetFileName(target).ToLowerInvariant();
    if(file.Contains("uninst")||file.Contains("unins0")||file.Contains("update"))continue;
    var idx=s.Programs.FindIndex(p=>string.Equals(p,target,StringComparison.OrdinalIgnoreCase));
    if(idx<0){s.Programs.Add(target);idx=s.Programs.Count-1;}
    Set(sc,"TargetPath",exe);Set(sc,"Arguments","--guard "+idx);
    Set(sc,"WorkingDirectory",Path.GetDirectoryName(target)??"");Set(sc,"IconLocation",target+",0");
    sc.GetType().InvokeMember("Save",BindingFlags.InvokeMethod,null,sc,null);
    hooked++;
   }catch{/* skrót we wspólnym folderze bez uprawnień – pomijamy */}
  }
  Save(s);
  return hooked;
 }

 private static IEnumerable<string> Shortcuts(DateTime sinceUtc){
  var dirs=new[]{Environment.SpecialFolder.DesktopDirectory,Environment.SpecialFolder.CommonDesktopDirectory,Environment.SpecialFolder.Programs,Environment.SpecialFolder.CommonPrograms}
   .Select(Environment.GetFolderPath).Where(d=>!string.IsNullOrEmpty(d)&&Directory.Exists(d)).Distinct(StringComparer.OrdinalIgnoreCase);
  foreach(var d in dirs){
   string[] files;try{files=Directory.GetFiles(d,"*.lnk",SearchOption.AllDirectories);}catch{continue;}
   foreach(var f in files){DateTime t;try{t=File.GetLastWriteTimeUtc(f);}catch{continue;}if(t>=sinceUtc.AddMinutes(-1))yield return f;}
  }
 }
 private static object Lnk(string path){var sh=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell")??throw new InvalidOperationException("Brak WScript.Shell"))!;return sh.GetType().InvokeMember("CreateShortcut",BindingFlags.InvokeMethod,null,sh,new object[]{path})!;}
 private static string? Get(object o,string p)=>o.GetType().InvokeMember(p,BindingFlags.GetProperty,null,o,null) as string;
 private static void Set(object o,string p,string v)=>o.GetType().InvokeMember(p,BindingFlags.SetProperty,null,o,new object[]{v});

 // ---------- Tryb strażnika (skrót: CCTVG.Straznik.exe --guard N) ----------
 public static async Task Run(int index){
  var (api,code,name)=Config();
  var s=Load(code);
  if(s==null||string.IsNullOrEmpty(s.KeyProtected)||index<0||index>=s.Programs.Count){Fail(name,"Brak aktywnej licencji na tym komputerze. Uruchom ponownie instalator i wpisz klucz CD-KEY.");return;}
  var program=s.Programs[index];
  if(!File.Exists(program)){Fail(name,"Nie znaleziono programu. Zainstaluj go ponownie instalatorem CCTVG.");return;}
  string key;try{key=Encoding.UTF8.GetString(ProtectedData.Unprotect(Convert.FromBase64String(s.KeyProtected),Entropy,DataProtectionScope.CurrentUser));}catch{Fail(name,"Nie można odczytać licencji. Uruchom ponownie instalator i wpisz klucz CD-KEY.");return;}

  var (first,msg)=await Verify(api,code,key);
  if(first==Check.Ok){s.LastOkUtc=DateTime.UtcNow;Save(s);}
  else if(first==Check.Denied){Fail(name,msg??"Licencja jest nieaktywna lub wygasła.");return;}
  else if(DateTime.UtcNow-s.LastOkUtc>OfflineGrace){Fail(name,"Brak połączenia z serwerem licencji od ponad 72 godzin. Połącz komputer z internetem i spróbuj ponownie.");return;}

  var dir=Path.GetDirectoryName(program)??"";
  using var proc=Process.Start(new ProcessStartInfo(program){WorkingDirectory=dir,UseShellExecute=false}) ?? throw new InvalidOperationException("Nie udało się uruchomić programu.");
  while(true){
   var exited=proc.WaitForExitAsync();
   if(await Task.WhenAny(exited,Task.Delay(CheckEvery))==exited)return;
   var (r,m)=await Verify(api,code,key);
   if(r==Check.Ok){s.LastOkUtc=DateTime.UtcNow;Save(s);continue;}
   if(r==Check.Offline&&DateTime.UtcNow-s.LastOkUtc<=OfflineGrace)continue;
   KillAll(proc,dir);
   Fail(name,r==Check.Denied?(m??"Licencja została dezaktywowana lub wygasła."):"Brak połączenia z serwerem licencji od ponad 72 godzin.");
   return;
  }
 }

 private static async Task<(Check,string?)> Verify(string api,string code,string key){
  try{
   using var resp=await Http.PostAsJsonAsync(api,new{license_key=key,product_code=code,device_id=DeviceId.Get(),device_name=Environment.MachineName});
   if((int)resp.StatusCode>=500)return (Check.Offline,null);
   var r=await resp.Content.ReadFromJsonAsync<Resp>();
   return resp.IsSuccessStatusCode&&r?.Valid==true?(Check.Ok,null):(Check.Denied,r?.Message);
  }catch{return (Check.Offline,null);}
 }

 private static void KillAll(Process main,string dir){
  try{if(!main.HasExited)main.Kill(true);}catch{}
  if(string.IsNullOrEmpty(dir))return;
  var root=Path.GetFullPath(dir).TrimEnd(Path.DirectorySeparatorChar)+Path.DirectorySeparatorChar;
  foreach(var p in Process.GetProcesses()){
   try{var f=p.MainModule?.FileName;if(f!=null&&Path.GetFullPath(f).StartsWith(root,StringComparison.OrdinalIgnoreCase))p.Kill(true);}catch{}finally{p.Dispose();}
  }
 }

 private static void Fail(string name,string message)=>MessageBox.Show(message+"\n\nPomoc: CCTVG, tel. 731 263 588, konradsensor2@gmail.com","CCTVG – "+name,MessageBoxButton.OK,MessageBoxImage.Warning);

 private sealed class Resp{[JsonPropertyName("valid")]public bool Valid{get;set;}[JsonPropertyName("message")]public string? Message{get;set;}}
}
