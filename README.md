# License Manager

Prywatny system zarządzania licencjami do własnych aplikacji Windows.

## Moduły
- `admin/` – panel administratora (React/Vite).
- `installer/` – instalator Windows w C#/.NET 8 z ekranem aktywacji CD-Key.
- `supabase/` – migracje PostgreSQL, RLS i Edge Functions.
- `.github/workflows/` – automatyczne budowanie instalatora.

## Status
To jest szkielet projektu gotowy do dalszej konfiguracji. Przed produkcyjnym użyciem należy skonfigurować Supabase, Stripe, sekrety GitHub Actions i adres API. Instalator nie zawiera przykładowego programu – po aktywacji wyświetla etap instalacji/uruchomienia do podpięcia właściwego pakietu.

## Wymagania
- Node.js 20+
- .NET 8 SDK (Windows target)
- Supabase project
- Konto Stripe (test mode na początek)

## Bezpieczeństwo
CD-Key jest przechowywany po stronie serwera jako hash. Decyzja o aktywacji, okresie ważności i limicie urządzeń zawsze zapada po stronie API. Nie umieszczaj klucza service-role Supabase ani sekretu Stripe w aplikacji klienckiej.

## Uruchomienie panelu
```bash
cd admin
npm install
npm run dev
```

## Budowanie instalatora
Na Windows lub w GitHub Actions:
```powershell
dotnet publish installer/LicenseManager.Installer/LicenseManager.Installer.csproj -c Release -r win-x64 --self-contained true
```

Szczegóły konfiguracji znajdują się w `docs/SETUP.md`.
