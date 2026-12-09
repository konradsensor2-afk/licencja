using System.Net.Http; using System.Net.Http.Json; using System.Text.Json.Serialization; using System.Windows;
namespace LicenseManager.Installer;
public partial class MainWindow : Window {
 private static readonly HttpClient Http = new();
 private const string ApiUrl = "https://YOUR_PROJECT.supabase.co/functions/v1/validate-license";
 public MainWindow(){InitializeComponent();}
 private async void Activate_Click(object sender,RoutedEventArgs e){
  var key=KeyBox.Text.Trim(); if(string.IsNullOrWhiteSpace(key)){StatusText.Text="Wpisz klucz CD-Key.";return;}
  if(ApiUrl.Contains("YOUR_PROJECT")){StatusText.Text="Skonfiguruj adres API w MainWindow.xaml.cs przed użyciem.";return;}
  try { StatusText.Text="Sprawdzam licencję…"; ((System.Windows.Controls.Button)sender).IsEnabled=false;
   var response=await Http.PostAsJsonAsync(ApiUrl,new { license_key=key, product_code="YOUR_PRODUCT_CODE", device_id=DeviceId.Get() });
   var result=await response.Content.ReadFromJsonAsync<ValidationResponse>();
   if(response.IsSuccessStatusCode && result?.Valid==true){StatusText.Text="Licencja aktywna. Możesz kontynuować."; MessageBox.Show("Licencja została aktywowana. Podłącz teraz właściwy pakiet instalacyjny.","Aktywacja",MessageBoxButton.OK,MessageBoxImage.Information);}
   else StatusText.Text=result?.Message ?? "Nie udało się aktywować licencji.";
  } catch(HttpRequestException){StatusText.Text="Brak połączenia z serwerem licencji.";} catch(Exception ex){StatusText.Text="Błąd: "+ex.Message;} finally { ((System.Windows.Controls.Button)sender).IsEnabled=true; }
 }
 private void Cancel_Click(object sender,RoutedEventArgs e)=>Close();
 private sealed class ValidationResponse { [JsonPropertyName("valid")] public bool Valid{get;set;} [JsonPropertyName("message")] public string? Message{get;set;} }
}
internal static class DeviceId { public static string Get(){var raw=Environment.MachineName+"|"+Environment.UserName; return Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(raw)));} }