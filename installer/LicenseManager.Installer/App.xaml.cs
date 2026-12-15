namespace LicenseManager.Installer;
public partial class App : System.Windows.Application {
 protected override async void OnStartup(System.Windows.StartupEventArgs e){
  base.OnStartup(e);
  var i=System.Array.IndexOf(e.Args,"--guard");
  if(i>=0){
   // Tryb strażnika licencji (skrót programu po instalacji z aktywatora CCTVG).
   ShutdownMode=System.Windows.ShutdownMode.OnExplicitShutdown;
   var idx=0;if(i+1<e.Args.Length)int.TryParse(e.Args[i+1],out idx);
   try{await Guard.Run(idx);}
   catch(System.Exception ex){System.Windows.MessageBox.Show("Strażnik licencji: "+ex.Message,"CCTVG",System.Windows.MessageBoxButton.OK,System.Windows.MessageBoxImage.Error);}
   Shutdown();return;
  }
  new MainWindow().Show();
 }
}
