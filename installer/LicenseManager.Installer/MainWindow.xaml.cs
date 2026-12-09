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
 public MainWindow(){
  InitializeComponent();
  var configPath=System.IO.Path.Combine(AppContext.BaseDirectory,"appsettings.json");
  using var config=JsonDocument.Parse(System.IO.File.ReadAllText(configPath));
  ApiUrl=config.RootElement.GetProperty("ApiUrl").GetString()??"";
  ProductCode=config.RootElement.GetProperty("ProductCode").GetString()??"";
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
    StatusText.Text="Licencja aktywna. Możesz kontynuować.";
    MessageBox.Show("Licencja została aktywowana. Podłącz teraz właściwy pakiet instalacyjny.","Aktywacja",MessageBoxButton.OK,MessageBoxImage.Information);
   } else StatusText.Text=result?.Message ?? "Nie udało się aktywować licencji.";
  } catch(HttpRequestException){StatusText.Text="Brak połączenia z serwerem licencji.";}
    catch(Exception ex){StatusText.Text="Błąd: "+ex.Message;}
    finally { ((System.Windows.Controls.Button)sender).IsEnabled=true; }
 }
 private void Cancel_Click(object sender,RoutedEventArgs e)=>Close();
 private sealed class ValidationResponse { [JsonPropertyName("valid")] public bool Valid{get;set;} [JsonPropertyName("message")] public string? Message{get;set;} }
}
internal static class DeviceId {
 public static string Get(){var raw=Environment.MachineName+"|"+Environment.UserName;return Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(raw)));}
}