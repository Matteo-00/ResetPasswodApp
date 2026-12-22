# Librerie esterne

Copie della libreria ufficiale `@supabase/supabase-js` (licenza MIT), prese
da npm (`dist/umd/supabase.js`) senza modifiche. Stanno nel sito, e non su un
servizio esterno, perché queste pagine trattano password e accessi: così nessun
altro può cambiare il codice che eseguono.

| File | Usato da | SHA-256 |
|---|---|---|
| `supabase-js-2.120.1.js` | `reset-password.html`, `confirm-email.html` | `cd6b2c20154d569a06b18f3e73493db0e2d59b2ae44dd8317a046a8613ca5246` |
| `supabase-js-2.45.4.js` | `reports/index.html` | `8596965fe918e656600a1b568d3a168f5c0d3d22a600886bb6f44a6555db01e7` |

Per aggiornare: aggiungere il file della nuova versione, cambiare il nome nelle
pagine e riprovare accesso, conferma email e cambio password.
