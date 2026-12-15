using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Windows;
namespace LicenseManager.Installer;
public partial class MainWindow : Window {
 private static readonly HttpClient Http = new(){Timeout=TimeSpan.FromSeconds(15)};
 private readonly string ApiUrl;
 private readonly string ProductCode;
 private readonly string ProductName;
 private readonly string PayloadType;
 public MainWindow(){
  InitializeComponent();
  using var stream=typeof(MainWindow).Assembly.GetManifestResourceStream("cctvg.config.json") ?? throw new InvalidOperationException("Brak konfiguracji");
  using var config=JsonDocument.Parse(stream);
  ApiUrl=config.RootElement.GetProperty("ApiUrl").GetString()??"";
  if(ApiUrl!="https://kssagkxicloqifejauvf.supabase.co/functions/v1/validate-license")throw new InvalidOperationException("Nieprawidłowy serwer licencji.");
  ProductCode=config.RootElement.GetProperty("ProductCode").GetString()??"";
  ProductName=config.RootElement.GetProperty("ProductName").GetString()??ProductCode;
  PayloadType=config.RootElement.GetProperty("PayloadType").GetString()??"html";
  if(!System.Text.RegularExpressions.Regex.IsMatch(ProductCode,"^[a-z0-9-]{1,80}$"))throw new InvalidOperationException("Nieprawidłowy kod produktu.");
 }
 private async void Activate_Click(object sender,RoutedEventArgs e){
  var key=KeyBox.Text.Trim();
  if(key.Length>256){StatusText.Text="Nieprawidłowy klucz.";return;}
  if(string.IsNullOrWhiteSpace(key)){StatusText.Text="Wpisz klucz CD-Key.";return;}
  if(ApiUrl.Contains("YOUR_PROJECT")||ProductCode.Contains("YOUR_PRODUCT")||string.IsNullOrWhiteSpace(ProductCode)){StatusText.Text="Uzupełnij ProductCode w appsettings.json.";return;}
  try {
   StatusText.Text="Sprawdzam licencję…";
   ((System.Windows.Controls.Button)sender).IsEnabled=false;
   var response=await Http.PostAsJsonAsync(ApiUrl,new { license_key=key, product_code=ProductCode, device_id=DeviceId.Get(), device_name=Environment.MachineName });
   var result=await response.Content.ReadFromJsonAsync<ValidationResponse>();
   if(response.IsSuccessStatusCode && result?.Valid==true){
    StatusText.Text="Licencja aktywna. Uruchamiam program…";
    if(PayloadType=="html"){await OpenWarehouse(key);Hide();}else{await InstallPayload(key);}
   } else StatusText.Text=result?.Message ?? "Nie udało się aktywować licencji.";
  } catch(HttpRequestException){StatusText.Text="Brak połączenia z serwerem licencji.";}
    catch(Exception ex){StatusText.Text="Błąd: "+ex.Message;}
    finally { ((System.Windows.Controls.Button)sender).IsEnabled=true; }
 }
 private async Task OpenWarehouse(string key){
  var root=System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"CCTVG",ProductCode);
  var assets=System.IO.Path.Combine(root,"assets");
  System.IO.Directory.CreateDirectory(assets);
  using(var src=typeof(MainWindow).Assembly.GetManifestResourceStream("cctvg.payload") ?? throw new InvalidOperationException("Brak programu"))
  using(var dst=System.IO.File.Create(System.IO.Path.Combine(assets,"index.html"))) await src.CopyToAsync(dst);
  var browser=new Microsoft.Web.WebView2.Wpf.WebView2();
  var window=new Window{Title="CCTVG – "+ProductName,WindowState=WindowState.Maximized,Content=browser};
  var timer=new System.Windows.Threading.DispatcherTimer{Interval=TimeSpan.FromMinutes(5)};
  bool checking=false;
  timer.Tick+=async (_,__)=>{
   if(checking)return;
   checking=true;
   try{
    using var response=await Http.PostAsJsonAsync(ApiUrl,new {license_key=key,product_code=ProductCode,device_id=DeviceId.Get(),device_name=Environment.MachineName});
    var result=await response.Content.ReadFromJsonAsync<ValidationResponse>();
    if(!response.IsSuccessStatusCode||result?.Valid!=true){timer.Stop();window.Close();}
   }catch{timer.Stop();window.Close();}
   finally{checking=false;}
  };
  window.Closed+=(_,__)=>{timer.Stop();browser.Dispose();Close();};
  try{
   var env=await Microsoft.Web.WebView2.Core.CoreWebView2Environment.CreateAsync(null,System.IO.Path.Combine(root,"profile"));
   await browser.EnsureCoreWebView2Async(env);
   browser.CoreWebView2.SetVirtualHostNameToFolderMapping("magazyn.cctvg.local",assets,Microsoft.Web.WebView2.Core.CoreWebView2HostResourceAccessKind.Deny);
   browser.CoreWebView2.Settings.AreDevToolsEnabled=false;
   browser.CoreWebView2.Settings.AreHostObjectsAllowed=false;
   browser.CoreWebView2.Settings.IsWebMessageEnabled=false;
   browser.CoreWebView2.PermissionRequested+=(_,args)=>args.State=Microsoft.Web.WebView2.Core.CoreWebView2PermissionState.Deny;
   browser.CoreWebView2.Settings.AreDefaultContextMenusEnabled=false;
   browser.CoreWebView2.NavigationStarting+=(_,args)=>{if(!args.Uri.StartsWith("https://magazyn.cctvg.local/",StringComparison.OrdinalIgnoreCase))args.Cancel=true;};
   browser.CoreWebView2.NewWindowRequested+=(_,args)=>args.Handled=true;
   browser.Source=new Uri("https://magazyn.cctvg.local/index.html");
   window.Show();timer.Start();
  }catch{browser.Dispose();throw;}
 }
 private async Task InstallPayload(string key){
  var root=System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"CCTVG",ProductCode,"package-"+Guid.NewGuid().ToString("N"));
  System.IO.Directory.CreateDirectory(root);
  var file=System.IO.Path.Combine(root,PayloadType=="zip"?"package.zip":"setup.exe");
  using(var src=typeof(MainWindow).Assembly.GetManifestResourceStream("cctvg.payload") ?? throw new InvalidOperationException("Brak pakietu"))
  using(var dst=System.IO.File.Create(file))await src.CopyToAsync(dst);
  if(PayloadType=="zip"){
   var dest=System.IO.Path.Combine(root,"files");
   using(var archive=System.IO.Compression.ZipFile.OpenRead(file)){
    if(archive.Entries.Count>5000||archive.Entries.Sum(x=>x.Length)>1024L*1024*1024)throw new InvalidOperationException("Archiwum przekracza dozwolony rozmiar.");
    foreach(var entry in archive.Entries){var full=System.IO.Path.GetFullPath(System.IO.Path.Combine(dest,entry.FullName));if(!full.StartsWith(System.IO.Path.GetFullPath(dest)+System.IO.Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase)||entry.FullName.Contains(':'))throw new InvalidOperationException("Nieprawidłowa ścieżka w ZIP.");}
   }
   System.IO.Compression.ZipFile.ExtractToDirectory(file,dest);
   System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(dest){UseShellExecute=true});
  }else if(PayloadType=="exe"){
   // Instalacja programu + strażnik licencji (sprawdza klucz przy każdym starcie i co 5 minut).
   StatusText.Text="Przygotowuję strażnika licencji…";
   await Task.Run(()=>Guard.Prepare(key,ProductCode,ProductName,ApiUrl));
   var started=DateTime.UtcNow;
   using(var setup=System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(file){UseShellExecute=true,WorkingDirectory=root})){
    StatusText.Text="Trwa instalacja programu… Dokończ ją w oknie instalatora.";
    if(setup!=null)await setup.WaitForExitAsync();
   }
   var hooked=0;
   for(var i=0;i<200&&hooked==0;i++){hooked=Guard.HookShortcuts(ProductCode,started);if(hooked==0){StatusText.Text="Czekam na zakończenie instalacji…";await Task.Delay(3000);}}
   StatusText.Text=hooked>0?"Gotowe. Uruchamiaj program skrótem z pulpitu lub menu Start – licencja jest sprawdzana automatycznie.":"Instalacja zakończona, ale nie znaleziono skrótu programu. Skontaktuj się z CCTVG: 731 263 588.";
   return;
  }else throw new InvalidOperationException("Nieobsługiwany format.");
 }
 private void Cancel_Click(object sender,RoutedEventArgs e)=>Close();
 private sealed class ValidationResponse { [JsonPropertyName("valid")] public bool Valid{get;set;} [JsonPropertyName("message")] public string? Message{get;set;} }
}
internal static class DeviceId {
 public static string Get(){var raw=Environment.MachineName+"|"+Environment.UserName;return Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(raw)));}
}