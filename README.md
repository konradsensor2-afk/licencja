# License Manager

Prywatny system licencjonowania aplikacji Windows: panel administratora, CD-Key, limit urządzeń, instalatory EXE i integracja płatności.

## Zawartość
- `admin/` – panel React/Vite z logowaniem linkiem e-mail, zarządzaniem programami, kluczami i uploadem EXE.
- `installer/` – instalator Windows WPF .NET 8 z ekranem aktywacji CD-Key.
- `supabase/` – migracje PostgreSQL i Edge Functions.
- `.github/workflows/` – kompilacja panelu i instalatora.

## Status wdrożenia
Schemat licencyjny, funkcje `admin-api` i `validate-license`, lista administratorów oraz prywatny bucket Storage są wdrożone na istniejącym projekcie Supabase wskazanym w `docs/SETUP.md`. Integracja Stripe oraz docelowy pakiet instalowanego programu wymagają jeszcze danych/plików właściciela.

## Start
Zobacz [docs/SETUP.md](docs/SETUP.md).
