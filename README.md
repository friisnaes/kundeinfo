# Friisnæs Coach Vault

En local-first coaching app, klar til statisk hosting på GitHub Pages.

## Hvad den gør
- Låser op med passphrase
- Gemmer data lokalt i IndexedDB
- Krypterer payload i browseren med Web Crypto API (AES-GCM)
- Klientoversigt, stamkort, sessionlog og action board
- Krypteret eksport/import
- Ingen backend, ingen analytics, ingen cloud

## Vigtig præcisering
Denne løsning er **GDPR-friendlier**, men ikke automatisk “GDPR-compliant”. Det afhænger også af dine processer, dataminimering, enhedssikkerhed, retention og behandlingsgrundlag.

## Lokal kørsel
Du kan åbne `index.html` direkte i browseren eller køre via en simpel lokal server.

Eksempel med Python:

```bash
python3 -m http.server 8080
```

Åbn derefter `http://localhost:8080`

## GitHub Pages deployment
1. Opret et repo, fx `coach-vault`
2. Upload filerne i denne mappe
3. Gå til **Settings → Pages**
4. Vælg **Deploy from a branch**
5. Vælg `main` og `/root`
6. Gem
7. Din app bliver publiceret som statisk site

## Sikkerhedscheckliste
1. Brug stærk passphrase
2. Brug stærk enhedslås
3. Tag krypterede backups
4. Del aldrig backupfiler ukrypteret
5. Undgå unødigt følsomme oplysninger
6. Overvej separat EU-hostet løsning hvis du vil have multi-device sync eller flere brugere

## Begrænsninger i version 1
- Ingen multi-device sync
- Ingen rolle/adgangsstyring
- Ingen server-side revisionslog
- Ingen databehandleraftale-lag
- Ingen formel retention-motor

## Version 2
Hvis du senere vil have sync eller medarbejderadgang, bør du flytte til en EU-hostet backend med adgangsstyring, audit logs og eksplicit databehandler-setup.
