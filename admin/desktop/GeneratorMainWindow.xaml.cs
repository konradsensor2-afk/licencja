using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Windows;
namespace LicenseManager.Installer;
public partial class MainWindow : Window {
 private static readonly HttpClient Http = new();
 private readonly string ApiUrl;
 private readonly string ProductCode;
 private readonly string ProductName;
 private readonly string PayloadType;
 public MainWindow(){
  InitializeComponent();
  using var stream=typeof(MainWindow).Assembly.GetManifestResourceStream("cctvg.config.json") ?? throw new InvalidOperationException("Brak konfiguracji");
  using var config=JsonDocument.Parse(stream);
  ApiUrl=config.RootElement.GetProperty("ApiUrl").GetString()??"";
  ProductCode=config.RootElement.GetProperty("ProductCode").GetString()??"";
  ProductName=config.RootElement.GetProperty("ProductName").GetString()??ProductCode;
  PayloadType=config.RootElement.GetProperty("PayloadType").GetString()??"html";
  if(!System.Text.RegularExpressions.Regex.IsMatch(ProductCode,"^[a-z0-9-]{1,80}$"))throw new InvalidOperationException("Nieprawidłowy kod produktu.");
 }
 private async void Activate_Click(object sender,RoutedEventArgs e){
  var key=KeyBox.Text.Trim();
  if(string.IsNullOrWhiteSpace(key)){StatusText.Text="Wpisz klucz CD-Key.";return;}
  if(ApiUrl.Contains("YOUR_PROJECT")||ProductCode.Contains("YOUR_PRODUCT")||string.IsNullOrWhiteSpace(ProductCode)){StatusText.Text="Uzupełnij ProductCode w appsettings.json.";return;}
  try {
   StatusText.Text="Sprawdzam licencję…";
   ((System.Windows.Controls.Button)sender).IsEnabled=false;
   var response=await Http.PostAsJsonAsync(ApiUrl,new { license_key=key, product_code=ProductCode, device_id=DeviceId.Get(), device_name=Environment.MachineName });
   var result=await response.Content.ReadFromJsonAsync<ValidationResponse>();
   if(response.IsSuccessStatusCode && result?.Valid==true){
    StatusText.Text="Licencja aktywna. Uruchamiam magazyn…";
    if(PayloadType=="html"){await OpenWarehouse(key);Hide();}else{await InstallPayload();StatusText.Text="Pakiet przekazany do instalacji.";}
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
   browser.CoreWebView2.Settings.AreDefaultContextMenusEnabled=false;
   browser.CoreWebView2.NavigationStarting+=(_,args)=>{if(!args.Uri.StartsWith("https://magazyn.cctvg.local/",StringComparison.OrdinalIgnoreCase))args.Cancel=true;};
   browser.CoreWebView2.NewWindowRequested+=(_,args)=>args.Handled=true;
   browser.Source=new Uri("https://magazyn.cctvg.local/index.html");
   window.Show();timer.Start();
  }catch{browser.Dispose();throw;}
 }
 private async Task InstallPayload(){
  var root=System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"CCTVG",ProductCode,"package-"+Guid.NewGuid().ToString("N"));
  System.IO.Directory.CreateDirectory(root);
  var file=System.IO.Path.Combine(root,PayloadType=="zip"?"package.zip":"setup.exe");
  using(var src=typeof(MainWindow).Assembly.GetManifestResourceStream("cctvg.payload") ?? throw new InvalidOperationException("Brak pakietu"))
  using(var dst=System.IO.File.Create(file))await src.CopyToAsync(dst);
  if(PayloadType=="zip"){
   var dest=System.IO.Path.Combine(root,"files");System.IO.Compression.ZipFile.ExtractToDirectory(file,dest);
   System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(dest){UseShellExecute=true});
  }else if(PayloadType=="exe"){
   System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(file){UseShellExecute=true,WorkingDirectory=root});
  }else throw new InvalidOperationException("Nieobsługiwany format.");
 }
 private void Cancel_Click(object sender,RoutedEventArgs e)=>Close();
 private sealed class ValidationResponse { [JsonPropertyName("valid")] public bool Valid{get;set;} [JsonPropertyName("message")] public string? Message{get;set;} }
}
internal static class DeviceId {
 public static string Get(){var raw=Environment.MachineName+"|"+Environment.UserName;return Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(raw)));}
}