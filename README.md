# Kompass (Webapp)

Persönliche Begleit-App als PWA. Daten liegen nur auf dem Gerät (localStorage). Kein Tracking.

## Auf dem iPhone installieren
1. Seite in **Safari** öffnen.
2. Teilen > **Zum Home-Bildschirm**. Die App danach von dort öffnen (nur so funktioniert Push auf iOS, ab iOS 16.4).
3. In den Einstellungen: PIN setzen, Warum und Texte anpassen.

## Push-Nachrichten einrichten (einmalig, ca. 10 Minuten)
Eine Webapp kann sich nicht selbst für später benachrichtigen. Darum gibt es eine kleine Supabase-Funktion, die jede Minute nachsieht, ob etwas fällig ist.

1. Eigenes Supabase-Projekt anlegen (nicht das Leads-CRM).
2. **SQL Editor:** Inhalt von `server/setup.sql` einfügen. Vorher `DEIN-PROJEKT` und `DEIN_KOMPASS_TOKEN` ersetzen (Token und Schlüssel stehen in `server/SECRETS.local.txt`, die Datei liegt nur auf deinem Mac). Ausführen.
3. **Edge Functions > Neue Funktion** `kompass`, Inhalt von `server/index.ts` einfügen, **Verify JWT ausschalten**, deployen.
4. **Edge Functions > Secrets:** `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `KOMPASS_TOKEN` aus `server/SECRETS.local.txt` eintragen.
5. In der App unter Einstellungen > Push-Server: Server-Adresse `https://DEIN-PROJEKT.supabase.co/functions/v1/kompass` und das Token eintragen, speichern, **Benachrichtigungen aktivieren**, **Testnachricht senden**.

Auf dem Server liegen nur: das Push-Abo deines Geräts und die neutralen Benachrichtigungstexte mit Uhrzeiten. Keine Check-in-Daten.

## Wochengespräch
Einstellungen > Wochengespräch: eigenen Anthropic-API-Key eintragen. Er bleibt auf dem Gerät. Beim Senden gehen die Daten der letzten 4 Wochen an Anthropic.

## Sicherung
Einstellungen > Sicherung herunterladen. Safari kann Daten löschen, wenn die App lange nicht benutzt wird.
