# Konfiguracja

## 1. Supabase
1. Utwórz projekt Supabase i ustaw zmienne środowiskowe w GitHub Actions / hostingu.
2. Uruchom migrację `supabase/migrations/202612090001_license_manager.sql`.
3. Wdróż Edge Function `validate-license`.
4. Ustaw `SUPABASE_URL`, `SUPABASE_ANON_KEY` w panelu oraz `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` jako sekrety Edge Function.
5. Utwórz konto administratora w Supabase Auth. Rola admin jest przypisywana wyłącznie zaufanym użytkownikom po stronie serwera.

## 2. Panel
```bash
cd admin
cp .env.example .env
npm install
npm run dev
```
Ustaw `VITE_SUPABASE_URL` i `VITE_SUPABASE_ANON_KEY`.

## 3. Instalator
Edytuj `installer/LicenseManager.Installer/appsettings.json` i ustaw publiczny adres funkcji walidującej licencję. Nie wpisuj sekretów serwerowych do instalatora.
```powershell
dotnet publish installer/LicenseManager.Installer/LicenseManager.Installer.csproj -c Release -r win-x64 --self-contained true
```

## 4. Stripe
Utwórz produkty i ceny w Stripe, skonfiguruj webhook po stronie serwera (subscription created/updated/deleted, invoice paid/payment failed). Weryfikuj podpis webhooka. Nie oznaczaj subskrypcji jako opłaconej na podstawie przekierowania przeglądarki.

## Ważne
Repozytorium zawiera bazowy szkielet. Przed produkcją dodaj testy, ograniczenia rate-limit, monitoring, politykę odzyskiwania urządzeń i pełną obsługę Stripe. Nie używaj testowego API jako jedynego zabezpieczenia aplikacji.
