# Security Notes

## Threat model
Denne app er designet til single-user brug på én enhed.

Den beskytter primært mod:
- tilfældig eksponering af data i browser-storage
- ukrypteret lokal lagring
- enkel uautoriseret adgang uden passphrase

Den beskytter ikke fuldt mod:
- kompromitteret enhed
- malware/keyloggers
- browser extensions med adgang til siden
- fysisk adgang til allerede oplåst enhed
- svage passphrases

## Sikkerhedsvalg
- Local-first storage i IndexedDB
- Krypteret payload med AES-GCM via Web Crypto API
- Nøgle afledt fra passphrase via PBKDF2
- Ingen eksterne scripts
- Ingen tracking eller analytics
- Auto-lock efter 10 minutters inaktivitet

## Anbefalet drift
- Brug dedikeret enhed eller separat browserprofil
- Hold OS og browser opdateret
- Brug fuld diskkryptering på enheden
- Brug stærk passphrase og enhedslås
- Opbevar backups sikkert
