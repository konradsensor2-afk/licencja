# Instalator Windows
Aplikacja WPF .NET 8 x64 pokazuje ekran CD-Key i odpytuje endpoint walidacji. Zmień `ApiUrl` oraz `product_code` przed testami. Identyfikator urządzenia w wersji startowej jest demonstracyjny; w produkcji należy zastosować stabilny identyfikator instalacji, ochronę przed podszywaniem i proces dezaktywacji urządzeń.

Budowanie: `dotnet publish -c Release -r win-x64 --self-contained true`.
Po poprawnej aktywacji należy podłączyć właściwy instalator/pakiet aplikacji. Ten projekt nie zawiera jeszcze plików docelowego programu.