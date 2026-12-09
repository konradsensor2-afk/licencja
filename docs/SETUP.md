# Konfiguracja License Manager

## Co jest już wdrożone
- Projekt Supabase: `Kierowca Flota Apka` (`kssagkxicloqifejauvf`, region EU Central).
- Schemat `licencje` z tabelami programów, CD-Key, licencji, urządzeń, abonamentów, płatności i logów aktywacji.
- RLS włączone dla tabel licencyjnych; dostęp do danych odbywa się przez funkcje serwerowe.
- Lista administratorów po stronie serwera zawiera zatwierdzony adres e-mail administratora.
- Edge Functions `admin-api` (JWT wymagany) i `validate-license` (publiczna walidacja klucza) są wdrożone.
- Prywatny Storage bucket `license-installers` jest utworzony.
- Repozytorium zawiera panel React i projekt instalatora WPF.

## 1. Uruchom panel lokalnie
W katalogu `admin`:
```bash
cp .env.example .env
npm install
npm run dev
```
Publiczny adres i klucz publishable są już wpisane do `.env.example`. Są to dane publiczne przeznaczone dla aplikacji klienckiej. Nie dodawaj do frontendu klucza secret/service-role.

Panel używa logowania linkiem e-mail (OTP). Po zalogowaniu serwer dodatkowo sprawdza adres na liście administratorów.

## 2. Ustawienia Supabase Auth
Otwórz [Supabase Dashboard](https://supabase.com/dashboard/project/kssagkxicloqifejauvf).
W Authentication → URL Configuration:
- ustaw Site URL na adres, pod którym będzie działał panel;
- dodaj Redirect URL dla lokalnego testu: `http://localhost:5173/**`;
- po publikacji dodaj dokładny adres produkcyjny panelu, np. domenę Vercel.
Dla wiarygodnej dostawy linków logowania skonfiguruj własny SMTP w Authentication → SMTP Settings. Bez SMTP limity i dostarczalność wiadomości mogą być ograniczone.

## 3. Dodaj pierwszy program
Zaloguj się do panelu zatwierdzonym adresem administratora, przejdź do Programy i dodaj nazwę, unikalny kod produktu (slug) oraz limit urządzeń. Następnie w Klucze CD-Key wygeneruj klucz testowy. Klucz jest pokazywany tylko raz — skopiuj go i zachowaj.

## 4. Instalator Windows
Ustaw `ProductCode` w `installer/LicenseManager.Installer/appsettings.json` na slug programu utworzony w panelu. Adres API jest już ustawiony na wdrożoną funkcję Supabase.
```powershell
dotnet publish installer/LicenseManager.Installer/LicenseManager.Installer.csproj -c Release -r win-x64 --self-contained true
```
Workflow GitHub Actions buduje instalator po zmianach w katalogu `installer/` i zapisuje plik jako artifact. Ten instalator jest jeszcze szkieletem aktywacji: po pozytywnej weryfikacji pokazuje komunikat. Aby instalował konkretny program, trzeba dostarczyć właściwy EXE/MSI lub jego źródła i określić sposób cichej instalacji.

## 5. Wgrywanie EXE
W panelu przejdź do Instalatory EXE, wybierz program i plik EXE. Plik trafi do prywatnego bucketu Storage; nie jest publicznie dostępny. Funkcje generują podpisane adresy do uploadu. Do pobierania w aplikacji klienckiej należy używać krótkotrwałych signed URLs.

## 6. Stripe — wymaga połączenia konta
Część Stripe nie jest jeszcze aktywna. Połącz konto Stripe z ChatGPT, a następnie skonfigurujemy produkty/ceny, checkout i podpisany webhook. Do wdrożenia produkcyjnego będą potrzebne klucze Stripe test mode oraz webhook signing secret; wprowadzaj je wyłącznie w sekrety Edge Functions, nigdy w GitHub source ani instalatorze.

## 7. Sekrety i bezpieczeństwo
Supabase Edge Functions otrzymują własne sekrety projektu automatycznie. Nigdy nie umieszczaj klucza secret/service-role w React, instalatorze ani repozytorium. Tabele schematu `licencje` nie mają polityk dostępu dla anon/authenticated — operacje realizuje backend z weryfikacją administratora.
