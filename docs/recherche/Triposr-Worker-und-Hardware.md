# Recherche: Lokale TripoSR-Laufzeit, Worker-Lifecycle und Hardware-Erkennung

**Stand:** 2026-12-20  
**Untersuchte PaKaChi-Revision:** `4e353e7aac5c583589a3b1d638f83e194aa4d930` auf `develop`  
**Ziel:** Bestehende lokale TripoSR-Integration vervollständigen und den Python-Inferenzprozess so verwalten, dass er keine GPU-/RAM-Ressourcen unnötig belegt.

## 1. Befund im aktuellen PaKaChi-Code

- `server/generation.mjs` ist bereits ein lokales, authentifiziertes HTTP-Gateway. Es bindet an `127.0.0.1`, prüft Host, Origin, Bearer-Token, Bildtyp/-signatur, Eingabegröße und Referenzmanifest und erlaubt nur einen aktiven Auftrag.
- Der Gateway-Auftrag ruft aktuell `generate()` aus `scripts/generate-model.mjs` auf.
- `generate()` startet für jeden Auftrag `run.py` als separaten Python-Prozess. Dadurch werden PyTorch/TripoSR und die Modellgewichte bei jedem Auftrag erneut initialisiert und danach wieder beendet. Es existiert noch kein eigenständiger Worker-Start-/Stop-Vertrag.
- `server/generation.mjs` hat keinen Status-/Start-/Stop-Endpunkt für einen persistenten Worker. Die aktuelle Studio-Bedienung startet/stoppt daher keinen dauerhaft verwalteten Worker.
- Der Installer speichert Backend, TripoSR-Repository und Python-Interpreter atomar. Die Hardware-Probe wird jedoch derzeit nur gefunden, wenn das separate Cross-Compiler-Framework an einem bekannten Pfad vorhanden ist.

## 2. TripoSR-Upstream: was für einen persistenten Worker möglich ist

Die offizielle `run.py` lädt `TSR.from_pretrained(...)`, setzt den Renderer-Chunk, verschiebt das Modell auf das ausgewählte Gerät und führt pro Bild `model([image], device=device)`, `model.extract_mesh(...)` und den Mesh-Export aus. Das Modellladen ist damit klar von der eigentlichen Bildverarbeitung/Inferenz trennbar. Ein eigener Worker kann dieselben offiziellen Python-APIs verwenden und das Modell einmal laden, ohne die CLI für jeden Auftrag neu zu starten. [Offizielle run.py](https://github.com/VAST-AI-Research/TripoSR/blob/main/run.py) · [TSR-Systemklasse](https://github.com/VAST-AI-Research/TripoSR/blob/main/tsr/system.py).

Die offizielle Gradio-Anwendung lädt das Modell bereits beim Import/Start in den Prozess und behält es für mehrere Anfragen. Das belegt das langlebige Modell-Lifecycle-Muster, macht Gradio aber nicht zur geeigneten PaKaChi-Integration: PaKaChi besitzt bereits einen authentifizierten Node-Gateway-Vertrag und sollte keinen zweiten HTTP-Server, keine zusätzliche öffentliche Bindung und keine parallele Weboberfläche benötigen. [Offizielle gradio_app.py](https://github.com/VAST-AI-Research/TripoSR/blob/main/gradio_app.py).

Upstream nennt Python >=3.8, PyTorch passend zur Plattform, aktualisiertes setuptools und die Abhängigkeiten aus `requirements.txt`. Die Standardausführung benötigt laut README ungefähr 6 GB **GPU-VRAM** für ein Einzelbild; das ist kein System-RAM-Wert. CPU-Ausführung ist möglich, aber deutlich langsamer. [TripoSR README / Installation und VRAM-Richtwert](https://github.com/VAST-AI-Research/TripoSR).

### Empfohlener Worker-Aufbau

1. Node bleibt Supervisor, Authentifizierungsgrenze, Upload-/Dateipfadbesitzer, Auftragsmanager und Ergebnisprüfer.
2. Node startet bei Bedarf einen dedizierten Python-Prozess ohne Shell.
3. Der Worker lädt TripoSR genau einmal und meldet erst danach `ready`.
4. Node und Worker kommunizieren über JSON Lines auf stdin/stdout. stdout ist ausschließlich maschinenlesbares Protokoll; stderr ist für Logs.
5. Node sendet nur Job-IDs und kontrollierte Dateien unter einem Gateway-eigenen Staging-Verzeichnis. Keine beliebigen Browserpfade oder Shellargumente.
6. Ein Inferenzslot verhindert parallele GPU-Aufträge. Nach Abschluss werden temporäre Bild-/Tensorreferenzen freigegeben; das Modell bleibt geladen.
7. Shutdown ist ein Protokollkommando. Worker gibt Modellreferenzen frei, führt Garbage Collection und CUDA-Cache-Freigabe aus und beendet den Prozess. Der Prozess-Exit gibt den CUDA-Kontext endgültig frei.

Ein eigener Python-HTTP-Server oder Gradio ist dafür nicht nötig. Das bestehende Node-Gateway bleibt der einzige lokale HTTP-Endpunkt.

## 3. Worker-Bedienung und Ressourcenregeln

### Sichtbare Steuerung

- **Worker starten** lädt Runtime/Modell und zeigt `starting` bis zum Readiness-Handshake.
- **Worker stoppen** blockiert neue Aufträge, wartet auf den aktiven Auftrag oder fordert eine ausdrückliche Abbruchentscheidung und führt dann Shutdown aus.
- Statusanzeige: `stopped / starting / ready / busy / stopping / failed`, PID, Laufzeit, Gerät, letzter Auftrag und letzte Aktivität.
- Eine Generierungsanforderung startet einen gestoppten Worker automatisch und wartet auf `ready`.
- Manuelles Starten bedeutet, dass der Worker nach einem Auftrag aktiv bleibt; er wird nicht nach jeder Generierung beendet.

### Idle-Regel

- Idle zählt erst nach vollständiger Auftragsbeendigung; während `busy` läuft kein Idle-Timer.
- Spätestens 45 Minuten nach dem letzten Auftrag wird eine Nachfrage angezeigt.
- Voreinstellung: 60 Sekunden unbeantwortet führt zum kontrollierten Stop. „Weiterlaufen“ verlängert um 15 Minuten und startet die Idle-Überwachung neu.
- Die Idle-Aufsicht liegt serverseitig im Node-Supervisor, nicht ausschließlich in einem Browser-Timer. Ein geschlossener/abgestürzter Tab kann die Frist nicht vereiteln.

### Programmende

- Ein expliziter Beenden-Befehl fragt vor dem Schließen, wenn der Worker aktiv ist.
- Bei aktivem Auftrag kann der Nutzer auf dessen Ende warten oder den Auftrag ausdrücklich abbrechen und dann Worker + Anwendung beenden.
- Abbruch der Nachfrage bedeutet: PaKaChi bleibt offen und der Worker bleibt unverändert.
- Browser-`beforeunload` ist nur eine zusätzliche Warnung. Browser schließen, Gateway beenden und Worker beenden sind unterschiedliche Ereignisse; deshalb muss die 45-Minuten-Regel unabhängig davon greifen.

### Stop-/Fehlerpfad

- Keine neuen Aufträge ab dem Zustand `stopping`.
- Worker erhält `shutdown`; Node wartet auf Bestätigung und Prozessende.
- Bei Timeout zuerst kontrollierter Abbruch, danach begrenzter harter Rückfall mit Prozessbaum-/Prozessgruppenbeendigung.
- POSIX: dedizierte Prozessgruppe; Windows: Kindprozessbaum berücksichtigen. Node-Dokumentation weist darauf hin, dass das Beenden eines Elternprozesses nicht automatisch alle Kindprozesse beendet.
- Absturz, ungültige Protokollnachricht, fehlender Readiness-Handshake und Timeout werden als `failed` angezeigt; es gibt keinen stillen Cloud-Fallback.

## 4. Hardware-Probe und Framework-Wiederverwendung

Die PaKaChi-Adapterdatei `scripts/hardware-probe-adapter.mjs` liest Schema 2 des vorhandenen Framework-Skripts. Die Upstream-Probe `scripts/hardware_probe.py` ist standardbibliotheksbasiert, läuft ohne Netzwerk, Prompts, Paketinstallation oder Elevation und liefert ein JSON-Profil. Der untersuchte Upstream-Stand ist Version 3.4.0, Framework-Commit `7f101c787a1bd2fad03e58583f711c58dd3c1383`; die Datei `scripts/hardware_probe.py` hat den Git-Blob-SHA (Git-Objektkennung) `428827bc0db0070b9d433fe9837e0616a8df3675`; dies ist keine SHA-256-Prüfsumme. Der Framework-Ordner `orchestrator/runtime/hardware_probe.py` ist laut Upstream-Kommentar byte-identisch zur Skriptdatei. [Framework-Probe](https://github.com/Smilez1985/LLM_Cross-Compiler_Framework/blob/main/scripts/hardware_probe.py) · [Schema 2](https://github.com/Smilez1985/LLM_Cross-Compiler_Framework/blob/main/configs/hardware_probe_schema.yml) · [Framework-Lizenz](https://github.com/Smilez1985/LLM_Cross-Compiler_Framework/blob/main/LICENSE.txt).

Die Framework-Lizenz enthält MIT-Bedingungen plus ausdrückliche Attributionsanforderungen. Eine gebündelte Kopie muss deshalb den Copyright-/Lizenztext und einen klaren Herkunfts-/Versionshinweis mitführen. Die Probe darf nicht eigenständig nachgebaut werden; Änderungen sollen gegen die Upstream-Quelle und das Schema getestet werden.

### Bereits erkannte CI-Regression

Auf `develop` Commit `4e353e7aac5c583589a3b1d638f83e194aa4d930` schlägt Workflow [#50638087539](https://github.com/Smilez1985/PaKaChi-SM/actions/runs/50638087539) in `tests/hardware-probe-adapter.test.mjs` fehl. Die Testfixture legt das Framework im gemeinsamen Elternverzeichnis an und erwartet anschließend für einen anderen Root `null`; der Adapter findet das Geschwisterverzeichnis dort weiterhin korrekt. Das Fixture wurde in Commit `5e78b12` mit isolierten Elternverzeichnissen korrigiert. Die Schema-2-Probe wurde samt vollständiger Upstream-Lizenz unter `scripts/vendor/LLM_Cross-Compiler_Framework/` gebündelt; der Adapter priorisiert sie. Der Folgelauf [#50641183178](https://github.com/Smilez1985/PaKaChi-SM/actions/runs/50641183178) ist vollständig erfolgreich (inklusive Probe-Test, Browser-Test und TypeScript).

### Installationsfester Abschluss

- Probe im PaKaChi-Repository mit Upstream-Revision und Lizenz-/Attributionsdatei bündeln.
- Adapter sucht zuerst die gebündelte Probe; explizit konfigurierte externe Probe bleibt möglich.
- Schema-2-Feldvalidierung und Quellhash festhalten; RAM und VRAM niemals addieren.
- CUDA-Empfehlung nur bei unterstützter PyTorch-CUDA-Runtime und ausreichend dediziertem, aktuell freiem VRAM.
- Probe-Fehler sichtbar machen und CPU-Pfad verfügbar halten; keine falsche GPU-Unterstützungsbehauptung.
- Die Hardware-Probe muss in einer frisch installierten PaKaChi-Instanz ohne separates Cross-Compiler-Repository funktionieren.

## 5. Runtime-Tuning: klare Trennung von TripoSR und llama.cpp

Die Framework-Komponenten `profile.py`, `hardware.py`, `llama_server.py` und `server_policy.py` sind als Architekturvorbilder für validierte Hardwareprofile, erneute Ressourcenmessung, Prozessverwaltung und strikte Parameter-Allowlisten relevant. Der Framework-Server und dessen Builder-/GGML-Optionen gehören jedoch zu llama.cpp. TripoSR ist ein PyTorch-Modell und benötigt keinen llama.cpp-Server.

Für TripoSR darf eine optionale Runtime-Policy nur bekannte, getestete TripoSR-Parameter freigeben, zum Beispiel `device`, `chunk-size` und `mc-resolution`. Tuning bleibt standardmäßig aus. Unbekannte Argumente und GGML-Flags werden abgewiesen. Vor jedem GPU-Auftrag wird freier VRAM neu geprüft; automatischer Wechsel auf CPU erfolgt nur nach expliziter Konfiguration/Bestätigung.

## 6. Abnahmekriterien

- Frische Installation findet die gebündelte Hardware-Probe ohne separates Framework.
- Externe Framework-Probe kann weiterhin explizit konfiguriert werden.
- Worker startet manuell und zeigt erst nach Modell-Readiness `ready`.
- Generierung startet Worker automatisch und lädt das Modell nur einmal.
- Ein Worker verarbeitet höchstens einen Auftrag gleichzeitig.
- Manuell gestarteter Worker bleibt nach dem Auftrag aktiv.
- Nach 45 Minuten Idle erscheint die Nachfrage; Timeout stoppt sicher, Verlängerung setzt die Frist zurück.
- Programmende warnt bei aktivem Worker und respektiert Abbruch der Nachfrage.
- Stoppen gibt Prozess und GPU-Kontext frei; keine verwaisten Python-/Kindprozesse.
- CI prüft Protokoll, Lifecycle, Idle-/Shutdown-Logik und Prozessbaum-Semantik mit Mock-Worker; keine echte Modell-/GPU-Inferenz.


## 7. Zentrale Gateway-Netzwerkpolitik und Sicherheitskontrolle

Die neue Anforderung ist strenger als „alle Provider-Aufrufe gehen über einen gemeinsamen Adapter“: Es soll genau einen kontrollierten Netzwerkpunkt geben, der als Orchestrator entscheidet, was wann wohin darf und welche Antworten zurück in PaKaChi gelangen. Das Gateway ist deshalb als zentraler Policy-Enforcer zu behandeln, nicht als optionaler Proxy.

### Architekturregeln

- Browser-/Studio-Renderer darf ausschließlich mit dem lokalen Gateway kommunizieren. Provider-Endpunkte und API-Schlüssel werden nicht im Frontend konfiguriert oder angesprochen.
- Das Gateway nimmt typisierte Aktionen entgegen und wählt selbst den passenden Provider-/Downloadadapter. Kein Client darf eine beliebige URL oder einen generischen „fetch diese Adresse“-Befehl übergeben.
- Jeder Provider/Download ist eine einzeln registrierte Capability mit default-deny, exakten erlaubten Hosts/Ports/Methoden/Pfaden, Datenformaten, Größen-/Zeitlimits und expliziter Benutzerfreigabe.
- Nur das Gateway darf externe Sockets öffnen. Worker kommuniziert über JSONL-stdin/stdout; keine TCP-/HTTP-Listener, keine API-Keys, keine direkten Download- oder Updatefunktionen.
- Gateway-Fehler oder verweigerte Policies führen zum Abbruch. Kein automatischer direkter Fallback, kein stiller Wechsel auf Cloud.
- Installer und Paketmanager sind ebenfalls Teil des Netzwerkmodells: Artefakte werden über den kontrollierten Downloadmanager mit erlaubten Quellen, Hash-/Signaturprüfung und Staging bezogen. Paketmanager dürfen nicht als unkontrollierter zweiter Egress-Pfad laufen.
- OS-Firewall-/Sandbox-Regeln ergänzen die Architektur: Worker- und Child-Prozesse ausgehend blockieren; nur Gateway erhält die erforderlichen ausgehenden Netzwerkrechte. Eine reine Anwendungsregel kann beliebige Socket-Aufrufe aus bereits laufendem Drittanbietercode nicht zuverlässig verhindern.

### SSRF, DNS und Redirects

OWASP empfiehlt exakte Host-Allowlisten statt Teilstring-/Suffixprüfungen, die Validierung aufgelöster IPv4- und IPv6-Adressen sowie die Bindung der Verbindung an die validierte IP, um DNS-Rebinding/TOCTOU zu verhindern. Vollständige benutzergesteuerte URLs sollen nicht ungeprüft übernommen werden; Scheme, Host, Port und Pfad werden aus einer bekannten Route gebaut. Redirects dürfen nicht ungeprüft auf ein anderes Ziel führen. Quelle: [OWASP SSRF Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html).

Node.js unterstützt Proxy-Konfiguration für Unternehmensnetzwerke; die offizielle Dokumentation warnt aber, dass ein Proxy selbst keine Sicherheits-/Anonymitätsgrenze ist und dass er nur vertrauenswürdig konfiguriert werden darf. Die Netzwerkpolicy muss daher im Gateway selbst erzwungen und nicht bloß durch beliebige `HTTP_PROXY`/`NO_PROXY`-Umgebungsvariablen behauptet werden. Quellen: [Node.js HTTP API – Proxy security considerations](https://nodejs.org/api/http.html), [Node.js Enterprise Network Configuration](https://nodejs.org/learn/http/enterprise-network-configuration).

### Verbindliche Prüffälle

1. Nicht registrierte Provider-/Downloadoperation wird vor DNS-/Socket-Aufbau abgewiesen.
2. Exakter erlaubter Host funktioniert; lookalike-/Suffix-/IDN-/userinfo-/Backslash-URL wird abgewiesen.
3. DNS-Auflösung auf Loopback, RFC1918, Link-Local, IPv6 ULA, Multicast oder reservierte Ziele wird abgewiesen.
4. DNS-Rebinding zwischen Policyprüfung und Connect kann die Verbindung nicht auf ein ungeprüftes Ziel umlenken.
5. Redirect zu einem nicht freigegebenen Host wird abgewiesen; Redirects sind standardmäßig deaktiviert.
6. Renderer, Python-Worker und Child-Prozesse können keine direkte externe Verbindung aufbauen (Test plus OS-Firewall-Abnahme).
7. Provider-Adapter können keine eigene URL, beliebige Header oder Credentials aus dem UI übernehmen.
8. Logs zeigen erlaubte/verweigerte Operationen, Ziel, Zeit, Bytes und Fehlercode, enthalten aber weder Token noch Bild-/Prompt-Nutzdaten.
9. Gateway-Ausfall führt zu einem kontrollierten Fehler und niemals zu einem direkten Netzwerk-Fallback.
10. Downloads und Paketinstallationen funktionieren nur über den freigegebenen Downloadmanager; Hash-/Signaturfehler verhindern atomare Übernahme.

Die Gateway-Architektur ist eine Sicherheitsgrenze mit expliziten OS-seitigen Abnahmekriterien. Ohne OS-Egress-Sperre ist „ein einziger Netzwerkpunkt“ nur eine Architekturkonvention und keine harte Prozessisolation.

## 8. Tatsächlicher Netzwerk-Egress im aktuellen Code (Audit 2026-12-20)

Der Code-Audit auf develop (97fd24f) bestätigt, dass die Gateway-Sicherheitsgrenze noch nicht durchgängig umgesetzt ist:

| Fundstelle | Tatsächliches Verhalten | Konsequenz |
|---|---|---|
| server/generation.mjs | Lokaler HTTP-Dienst auf 127.0.0.1 mit Bearer-Token, Origin-/Host-Prüfung und Einzelauftragslimit. | Gute lokale Transportgrenze, aber kein zentraler externer Egress-Gateway. |
| server/local/tunnel.mjs | fetch() lädt Release-Metadaten von api.github.com und das ZIP über eine GitHub-Release-URL. Die Prüfsumme wird danach gegen das Release-Metadatum verglichen. | Direkter externer Egress aus dem lokalen Anwendungsprozess; muss auf typisierte Gateway-Operationen umgestellt werden. |
| src/provider-discovery.ts | Browserseitiges fetch() fragt /models bzw. Ollama /api/tags an. Profil-Endpunkte sind frei konfigurierbar; Redirects sind deaktiviert und Antworten begrenzt. | Renderer kommuniziert direkt mit konfigurierten Zielen. Die vorhandenen URL-/Token-Prüfungen ersetzen weder Gateway-Freigabe noch DNS-/IP-Prüfung. |
| src/generation-adapter.ts | Browserseitiges fetch() spricht ausschließlich den lokal validierten TripoSR-Endpunkt auf 127.0.0.1 an. | Lokale Gateway-Kommunikation; künftig über den zentralen Loopback-Gateway-Vertrag vereinheitlichen. |
| src/main.ts | fetch() lädt lokale, unter BASE_URL bereitgestellte Avatar-/Model-Zoo-Dateien. | Kein externer Provider-Egress, bleibt aber eine lokale HTTP-Ressource. |
| server/local/tunnel.mjs Statusprüfung | fetcher() fragt die aus einer lokalen Health-Datei gelesene Loopback-Adresse ab. | Lokale Prozessdiagnose, keine externe Route; Ziel trotzdem strikt auf Loopback begrenzt. |

Die Provider-Discovery-Tests belegen bereits Redirect-Sperre, Token-Schutz für Remote-HTTP, Größenlimit, Timeout und Abbruch. Sie testen jedoch keine Gateway-Route, DNS-Auflösung, IP-Klassifikation oder OS-Egress-Sperre. Der Tunnel-Test injiziert aktuell einen generischen Fetcher und prüft Release-Digest/Installation; auch hier fehlt eine Gateway-Policy.

### Umsetzungsreihenfolge aus dem Audit

1. Einen serverseitigen Gateway-Prozess/Modulvertrag mit typisierten Operationen einführen. Keine generische URL-Proxyfunktion und keine vom Renderer gelieferten freien Ziel-URLs.
2. Tunnel-Metadaten und Release-Download auf explizite Gateway-Operationen umstellen; Redirect-Ziele einzeln validieren, DNS-Ergebnisse gegen nicht-öffentliche/reservierte IPv4-/IPv6-Bereiche prüfen und die Verbindung an die validierte IP binden.
3. Provider-Discovery aus dem Renderer entfernen. Die UI sendet nur Profil-ID/Operation an das Gateway; Endpunkt, Credential und Route werden serverseitig aus einer registrierten/freigegebenen Capability aufgelöst.
4. Provider-Ausführung und spätere Modell-/Paketdownloads in dieselbe Route-Registry überführen. Lokale Loopback-Dienste getrennt als lokale Capability markieren.
5. Tests ergänzen: unbekannte Operation ohne DNS/Socket, Host-Lookalikes, private/reservierte IPs, DNS-Rebinding, Redirect-Hostwechsel, Gateway-Ausfall ohne Fallback und Secret-/Payload-Redaktion.
6. Erst danach OS-seitige Egress-Regeln für Python-Worker und Child-Prozesse auf Windows/Linux implementieren und in einer echten Prozess-Abnahme prüfen.

**Historischer Auditstatus:** Die damals offenen Provider-Discovery- und Tunnel-Download-Pfade wurden inzwischen teilweise umgestellt. Der aktuelle Implementierungsstand und die weiterhin offenen Egress-Pfade stehen in Abschnitt 9.

## 9. Gateway-Implementierung – Stand 2026-12-20

Der lokale PaKaChi-Server (`server/local/app.mjs`) hostet jetzt das erste serverseitige Gateway-Modul (`server/local/gateway.mjs`). Es ist ein Bestandteil des lokalen Orchestrators, noch kein separat isolierter Prozess und noch keine vollständige Betriebssystem-Sicherheitsgrenze.

### Bereits über das Gateway geführt

- **Provider-Modelllisten:** Die Provider-Oberfläche verwendet `src/local-gateway-client.ts` und ruft ausschließlich `/api/local/provider-discovery` auf. Die lokale Laufzeitkennung ist Voraussetzung; ohne lokale PaKaChi-Laufzeit schlägt die Abfrage geschlossen fehl. Es gibt keinen Browser-Direkt-Fallback. Der API-Aufruf verlangt die lokale HttpOnly-Sitzung und CSRF-Token. Die UI sendet nur Adaptertyp, gespeicherte Basisadresse und den nur sitzungsweise gehaltenen Token; der Gateway leitet daraus ausschließlich die festgelegte GET-Modelllistenroute ab. Prompts und Bilder werden bei dieser Abfrage nicht übertragen.
- **Tunnel-Client-Release:** `server/local/tunnel.mjs` lädt Release-Metadaten und ZIP-Dateien nicht mehr selbst. Es verwendet die typisierten Gateway-Funktionen `fetchTunnelReleaseMetadata()` und `downloadTunnelRelease()`. Zielhost und Pfad sind fest im Gateway definiert (`api.github.com` bzw. `github.com` für `openai/tunnel-client`); Tag, Plattform und Architektur werden validiert. Größenlimits: 2 MiB Metadaten und 80 MiB Release-Archiv. Der Installer prüft weiterhin den vom Release-Metadatum gelieferten SHA-256-Digest vor der Installation. Ohne Gateway-Funktion gibt es keinen direkten Netzwerk-Fallback.

### Aktuelle Transport- und SSRF-Grenzen

- Externe Providerziele benötigen HTTPS; HTTP ist auf Loopback beschränkt.
- IPv4- und IPv6-Adressen werden gegen private, reservierte, Dokumentations-, Link-Local-, Multicast- und weitere nicht öffentliche Bereiche geprüft. IPv6 wird nur für erkannte globale Unicast-Adressen zugelassen.
- Bei DNS-Namen werden alle aufgelösten Adressen geprüft. Sobald eine Antwort nicht öffentlich ist, wird das Ziel abgewiesen. Die Verbindung verwendet die geprüfte IP über eine feste `lookup`-Antwort, behält aber den ursprünglichen Hostnamen für Host-Header und TLS-Zertifikatsprüfung bei.
- Es gibt keine automatische Redirect-Verfolgung. Antworten und Laufzeiten sind begrenzt; Modelllistenantworten maximal 1 MiB, höchstens zehn Seiten und 5.000 Modell-IDs.
- Provider-Tokens bleiben im UI-Sitzungsspeicher und werden nur bei einer ausdrücklich ausgelösten Modelllistenabfrage an den Gateway übergeben. Die Gateway-Antwort enthält keine Zugangsdaten.

### Tests und verbleibende Lücken

Regressionen decken private/reservierte IPv4- und IPv6-Ziele, gemischte DNS-Antworten, DNS-Auflösung, Loopback, feste Tunnel-Release-URLs, Größenlimits, CSRF-/Sitzungsschutz, fehlenden Gateway ohne Fallback und die Browser-Anbindung ab. Der Image-Reference-Workflow wurde um `tests/provider-gateway.test.mjs`, `tests/local-gateway.test.mjs`, `tests/local-gateway-client.test.ts` und `tests/local-tunnel.test.mjs` erweitert. Der vollständige Image-Reference-Lauf [#50643534872](https://github.com/Smilez1985/PaKaChi-SM/actions/runs/50643534872) für Code-Commit `073b18c` ist vollständig erfolgreich (inklusive Gateway-/Tunneltests, Browser-Crop-E2E und TypeScript).

**Noch nicht erfüllt ist „Gateway als einziger Netzwerkpunkt“ für die gesamte Anwendung:**

- **TripoSR-Gewichte:** `scripts/generate-model.mjs` startet das offizielle `run.py` derzeit ohne lokalen Modellpfad und ohne Offline-Modus. `TSR.from_pretrained()` lädt daher `config.yaml` und `model.ckpt` über `huggingface_hub`; `DINOSingleImageTokenizer` lädt zusätzlich `facebook/dino-vitb16/config.json`. Das offizielle `model.ckpt` ist rund 1,68 GB groß; für die geprüfte Revision `2ba2f5591f8eb0821784764ab9ab99a12e1abb08` ist SHA-256 `429e2c6b22a0923967459de24d67f05962b235f79cde6b032aa7ed2ffcd970ee` dokumentiert. Diese Python-seitigen Downloads sind noch direkter externer Egress. Nächster Schritt: Gateway-Downloadmanager mit Streaming auf Datei, festen Repository-/Revisions-/Datei-Allowlisten, SHA-/Git-Blob-Prüfung, Staging/atomarer Aktivierung und anschließendem Offline-Worker. Quellen: [TSR.from_pretrained](https://github.com/VAST-AI-Research/TripoSR/blob/main/tsr/system.py), [DINO-Tokenizer](https://github.com/VAST-AI-Research/TripoSR/blob/main/tsr/models/tokenizers/image.py), [TripoSR model.ckpt und SHA-256](https://huggingface.co/stabilityai/TripoSR/blob/2ba2f5591f8eb0821784764ab9ab99a12e1abb08/model.ckpt), [DINO config.json](https://huggingface.co/facebook/dino-vitb16/blob/f205d5d8e640a89a2b8ef0369670dfc37cc07fc2/config.json).
- **Ollama:** `scripts/setup-ollama.mjs` fragt die externe Ollama-Registry direkt ab. Der lokale Ollama-Dienst führt den eigentlichen Modell-Pull selbst aus; auch dieser Prozess hat aktuell unkontrollierten Egress. Eine bloße Gateway-Abfrage des Manifests würde den Pull nicht absichern.
- **Lokaler TripoSR-Transport:** Die Browser-Generation kommuniziert derzeit direkt mit dem lokalen Loopback-Dienst `server/generation.mjs`. Das ist kein externer Zielhost, aber noch keine einheitliche lokale Gateway-Capability.
- Modell-/Paketdownloads, weitere Provider-Ausführungen, Updates und spätere Plugins müssen noch in die Route-/Capability-Registry überführt werden. Auch `install.ps1`/`install.sh` sowie npm-/pip-Paketmanager benötigen eine kontrollierte Bootstrap-Downloadstrecke.
- OS-seitige Egress-Sperren für Worker und Kindprozesse unter Windows/Linux fehlen. Der Node-/Python-Code allein kann nicht garantieren, dass fehlerhafte Abhängigkeiten keine eigenen Sockets öffnen.
- Eine vollständige Audit-Policy mit Benutzerfreigabe pro externer Route, zentraler Secret-Verwaltung und redigierten Entscheidungsprotokollen ist noch offen.

**Sicherheitsstatus:** Provider-Modelllisten und Tunnel-Client-Release laufen über den lokalen Gateway. Die globale Egress-Isolation ist ausdrücklich noch nicht abgeschlossen. Kein stiller Cloud- oder Direktzugriffs-Fallback ist vorgesehen.
## Quellen

- [TripoSR README](https://github.com/VAST-AI-Research/TripoSR)
- [TripoSR CLI run.py](https://github.com/VAST-AI-Research/TripoSR/blob/main/run.py)
- [TripoSR TSR implementation](https://github.com/VAST-AI-Research/TripoSR/blob/main/tsr/system.py)
- [TripoSR Gradio app](https://github.com/VAST-AI-Research/TripoSR/blob/main/gradio_app.py)
- [LLM Cross-Compiler Framework hardware probe](https://github.com/Smilez1985/LLM_Cross-Compiler_Framework/blob/main/scripts/hardware_probe.py)
- [Framework hardware schema](https://github.com/Smilez1985/LLM_Cross-Compiler_Framework/blob/main/configs/hardware_probe_schema.yml)
- [Framework LICENSE.txt](https://github.com/Smilez1985/LLM_Cross-Compiler_Framework/blob/main/LICENSE.txt)
- [Node.js v24 child_process API](https://nodejs.org/download/release/latest-v24.x/docs/api/child_process.html)
- [OWASP SSRF Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html)
- [Node.js HTTP API – Proxy security considerations](https://nodejs.org/api/http.html)
- [Node.js Enterprise Network Configuration](https://nodejs.org/learn/http/enterprise-network-configuration)

## 10. Pinned TripoSR-Assets und Gateway-Download

Die TripoSR-Gewichte werden nicht mehr als frei auflösbare Modell-ID behandelt. Für den Asset-Manager ist die Modellrevision `2ba2f5591f8eb0821784764ab9ab99a12e1abb08` festgelegt. Erlaubt sind ausschließlich `config.yaml`, `model.ckpt` und `facebook/dino-vitb16/config.json`; die Gewichte werden mit SHA-256, die kleinen Konfigurationsdateien mit Git-Blob-SHA-1 geprüft. Downloads werden größenbegrenzt in temporäre Dateien geschrieben und erst nach vollständiger Prüfung atomar aktiviert. Vorhandene Dateien werden vor Wiederverwendung erneut geprüft.

Die HTTPS-Weiterleitung darf nur auf explizit dokumentierte Hugging-Face-Downloadhosts erfolgen. Die aktuelle offizielle Hub-Dokumentation nennt unter anderem `huggingface.co`, `cas-server.xethub.hf.co`, `transfer.xethub.hf.co`, regionale CDN-Hosts und LFS-CDNs; sie warnt vor wechselnden Download-Endpunkten. Deshalb gibt es keine pauschale `*.hf.co`-Freigabe. Ein unbekannter Redirect-Host blockiert den Download und muss anhand einer dokumentierten Upstream-Änderung geprüft und gezielt ergänzt werden. [Hugging Face: Download hinter Proxy/Firewall](https://huggingface.co/docs/hub/models-downloading).

**Integrationsstatus:** Der neue Asset-Manager liegt als Gateway-nahe Komponente mit injizierbarem Transport für Tests vor; er ist noch nicht über `createProviderGateway` oder einen lokalen API-Endpunkt exponiert und noch nicht an den Installations-/Generierungsablauf angeschlossen. Insbesondere läuft TripoSR damit noch nicht offline und direkte Downloads sind noch nicht unterbunden. Als nächster Integrationsschritt folgen lokaler Gateway-Endpunkt, Offline-Worker-Aufruf und OS-seitige Egress-Sperre.
