# PaKaChi-SM – Benchmark-Design

Teil der Benchmark-Blaupause · [Roadmap](roadmap.md) · [Changelog](changelog.md)

## Zweck und Geltungsbereich

Dieser Bereich beschreibt ausschließlich den reproduzierbaren lokalen Benchmark für Bild-zu-3D-Generatoren, KI-Rigging und die daraus entstehenden PaKaChi-Artefakte. Er ersetzt weder `docs/Design.md` noch die allgemeine Projekt-Roadmap. Produktfunktionen, Studio-UI, Installer des Gesamtprodukts und allgemeine Laufzeitarbeiten gehören nicht hierher.

Der Benchmark soll auf echter Zielhardware reproduzierbar feststellen, welche Kandidaten mit den offiziellen PaKaChi-Referenzen brauchbare Geometrie, Materialien und Rigging-Ergebnisse erzeugen. Ein erfolgreicher Programmstart oder GLB-Import ist kein Qualitätsnachweis. Die Originalformen bleiben die maßgebliche Referenz; generische Ersatzbilder sind unzulässig.

## Verbindliche Arbeits- und Repository-Regeln

- Aktiver Entwicklungsbranch ist `develop`. `main` enthält ausschließlich freigegebene Meilensteine.
- Keine Commits, solange eine relevante CI-Ausführung läuft. Erst Ergebnisse prüfen, Fehler beheben und anschließend committen.
- Keine Merge-Aktion ohne ausdrückliche Freigabe. Keine unnötigen PR-Ansammlungen.
- Reine Dokumentationsänderungen lösen keine CI-Pflicht aus. Änderungen an ausführbarem Code erhalten passende Tests und eine echte CI-Prüfung.
- In kleinen, abgeschlossenen Schritten arbeiten. Jeder Roadmap-Punkt muss in einem Arbeitsschritt implementierbar, testbar und reviewbar sein. Keine Sammel-Meilensteine mit mehreren unabhängigen Baustellen.
- Fertiggestellte Punkte werden vollständig aus der Roadmap entfernt und mit Datum sowie passender Version im Changelog dokumentiert. Keine erledigten Punkte als Historie in der Roadmap stehen lassen.
- Der Benchmark-Changelog folgt Keep a Changelog: Abschnitte wie Added, Changed, Fixed, Removed und Security nur bei Bedarf. **Kein Abschnitt Unreleased**; offene Arbeit steht ausschließlich in der Roadmap.
- Versionsnummern beziehen sich auf den Benchmark-Bereich und werden unabhängig von PaKaChi-SM-Releases geführt. Vorläufige Dokumentationsbasis: 0.1.0.
- Bestehende Projektdateien und Modelle niemals überschreiben oder automatisch übernehmen. Benchmark-Ausgaben sind isolierte Kandidaten.
- Keine fremden Internetillustrationen als Ersatz für die offiziellen Tier- und Arbeitsform-Referenzen verwenden.
- Keine Behauptung über gemessene Qualität, Hardwarefähigkeit oder erfolgreiche Installation ohne tatsächlich ausgeführten und protokollierten Test.

## Architektur und Verzeichnisvertrag

Der Bereich wird schrittweise unter `benchmark/` aufgebaut. Die Blaupause liegt in `benchmark/blaupause/`.

Vorgesehene Struktur:

```text
benchmark/
  blaupause/
    design.md
    roadmap.md
    changelog.md
  install.ps1
  uninstall.ps1
  run.ps1
  cli/
  lib/
  adapters/
  manifests/
  results/
  cache/
  tests/
```

Noch nicht implementierte Verzeichnisse und Skripte werden erst mit dem jeweiligen Roadmap-Schritt angelegt. `results/` enthält dauerhafte Messberichte und darf durch Deinstallation nicht entfernt werden. `cache/` enthält verwaltete Downloads und Laufzeitdaten; sein Inhalt wird nur nach Manifest- und Besitzprüfung entfernt.

## Grundprinzipien

### 1. Local-first und reproduzierbar

- Inferenz und Qualitätsmessung laufen lokal auf der ausgewählten Hardware oder in einer ausdrücklich eingerichteten VM.
- Kein stiller Cloud-Fallback, keine ungefragten Uploads von Referenzbildern oder Ergebnissen und keine versteckten API-Kosten.
- Jeder Lauf erfasst Repository-Commit, Benchmark-Version, Adapter-/Modellrevision, Parameter, Seeds, Eingabe- und Ausgabehashes sowie den tatsächlichen Ausführungsbefehl.
- Netzwerkzugriffe für Downloads werden explizit ausgelöst, auf bekannte Quellen begrenzt und mit Hash-/Integritätsprüfung abgesichert. Inferenzadapter selbst arbeiten offline, sofern das Modell vollständig bereitgestellt ist.

### 2. Idempotenter Installer

`install.ps1` muss beliebig oft ausführbar sein und denselben gültigen Zustand erhalten:

1. Vor jeder Änderung Betriebssystem, Architektur, PowerShell, Python-/Node-Verfügbarkeit, Speicherplatz und Hardware erfassen.
2. Vorhandene kompatible Abhängigkeiten erkennen und wiederverwenden.
3. Nur tatsächlich fehlende, für den gewählten Benchmark benötigte Komponenten installieren.
4. Abhängigkeiten bevorzugt in einer benchmark-eigenen isolierten Umgebung installieren; keine globalen Python-Pakete und keine Änderungen an der PaKaChi-Hauptumgebung.
5. Installationsschritte atomar bzw. mit überprüfbarem Abschlussmarker ausführen.
6. Bei Abbruch einen eindeutig erkennbaren Zustand hinterlassen, der einen sicheren erneuten Lauf erlaubt.
7. Keine Treiber, Firmware, Host-CUDA-Installation, globale PATH-Werte oder Systemrichtlinien verändern.
8. Vor Downloads und Installationen Quelle, Version, Lizenz und benötigten Speicherplatz anzeigen bzw. im Manifest festhalten.

Ein erneuter Installationslauf prüft den tatsächlichen Zustand und überspringt intakte, bereits verwaltete Komponenten. Ein bloß vorhandenes Manifest gilt nicht als Beweis einer intakten Installation.

### 3. Manifest und Besitznachweis

Jede Benchmark-Installation besitzt ein versioniertes Manifest. Es dokumentiert mindestens:

- Manifest-Schema, Benchmark-Version, Installations-ID, Zeitstempel und Installationswurzel;
- Host-/VM-Kennung in nicht geheimnisvoller, datensparsamer Form sowie Betriebssystem und Architektur;
- ausgewählte Benchmark-Adapter und deren Versionen/Revisionen;
- jede Abhängigkeit mit Name, Version, Quelle, Lizenz, Installationsort, Prüfergebnis und Hash soweit verfügbar;
- Zustand vor der Installation: bereits vorhanden, kompatibel und wiederverwendet;
- Zustand nach der Installation: durch diesen Installer neu angelegt oder installiert;
- explizites Besitzmerkmal `installedByThisRun` und zugehörige verwaltete Pfade;
- fehlgeschlagene, übersprungene und noch nicht verifizierte Schritte.

Nur Komponenten mit `installedByThisRun: true`, passendem Installationsbeleg und innerhalb der verwalteten Installationswurzel dürfen vom Uninstaller entfernt werden. Vorhandene oder nur erkannte Abhängigkeiten werden als `installedByThisRun: false` protokolliert und niemals entfernt.

Das Manifest wird sicher geschrieben (temporäre Datei, Validierung, atomarer Austausch), gegen Pfad-Traversal geschützt und vor jeder Deinstallation auf Schema, Installations-ID, Wurzel und Besitzbelege geprüft. Bei fehlendem, beschädigtem, widersprüchlichem oder fremdem Manifest bricht die Deinstallation ohne Löschaktion ab.

### 4. Sicherer Uninstaller

`uninstall.ps1` entfernt ausschließlich Ressourcen, die der Benchmark-Installer nachweislich neu angelegt hat. Es gilt deny-by-default:

- keine Deinstallation bereits vorhandener Python-/Node-/Git-/CUDA-/Treiber-Komponenten;
- keine Entfernung von Dateien außerhalb der verwalteten Benchmark-Installationswurzel;
- keine Löschung von Benutzerdateien, Referenzen, Ergebnissen oder fremden Caches;
- keine rekursive Löschung anhand bloßer Verzeichnisnamen;
- vor jeder Löschaktion Pfad kanonisieren, Eigentumsnachweis prüfen und Ziel gegen die Installationswurzel validieren;
- wenn eine neu installierte Komponente inzwischen von fremden Dateien genutzt oder verändert wird, konservativ abbrechen bzw. nur eindeutig eigene Dateien entfernen;
- Manifest und Deinstallationsprotokoll nachvollziehbar erhalten; Ergebnisse bleiben immer erhalten.

Der Uninstaller muss auch nach einem teilweise fehlgeschlagenen Installationslauf sicher funktionieren. Wiederholte Deinstallation ist idempotent.

### 5. CLI und gezielte Auswahl

Die CLI muss zuerst die verfügbaren Benchmarks und deren Voraussetzungen anzeigen können. Geplante Bedienung:

- `--list`: verfügbare Benchmarks und Status anzeigen;
- `--only triposr`, `--only trellis2`, `--only step1x3d`, `--only skintokens`: genau einen Adapter ausführen;
- `--all`: alle auf der erkannten Hardware freigegebenen Adapter ausführen;
- `--dry-run`: geplante Aktionen ohne Installation oder Inferenz anzeigen;
- `--install-only`: nur Voraussetzungen bereitstellen;
- `--uninstall`: manifestgestützt deinstallieren;
- `--results <path>`: Ergebnisziel explizit wählen;
- `--help`: Befehle, Optionen und Exitcodes erklären.

Ein nicht unterstützter oder hardwareseitig nicht geeigneter Adapter wird als `skipped` mit konkretem Grund protokolliert; er darf nicht unbemerkt auf einen anderen Adapter oder Cloud-Dienst ausweichen.

### 6. Hardwareerkennung und Hyper-V

- Host und VM werden getrennt inventarisiert. Ein VM-Ergebnis darf nicht als native Host-Inferenz ausgegeben werden.
- CPU, logische Kerne, System-RAM, GPU-Modell, dedizierter VRAM, freier VRAM, Treiber, CUDA-/Runtime-Version und Betriebssystem werden getrennt erfasst.
- Vorhandene PaKaChi-Hardwareerkennung bzw. der Adapter für das LLM Cross-Compiler Framework wird bevorzugt wiederverwendet; Lizenz-/Attributionsbedingungen bleiben erhalten.
- `nvidia-smi` dient der Diagnose und Telemetrie, ist aber allein kein GPU-Passthrough. CUDA in einer Hyper-V-VM erfordert eine für Host, Gast, GPU und Treiber unterstützte Passthrough-Konfiguration (z. B. GPU-P oder DDA). Das Setup wird vorab geprüft und niemals stillschweigend am Host umkonfiguriert.
- PowerShell Direct darf nur verwendet werden, wenn Host und VM die technischen Voraussetzungen erfüllen und der Nutzer die VM-Verbindung bereitgestellt bzw. freigegeben hat.
- Ist kein unterstütztes GPU-Passthrough verfügbar, werden VM-CPU-Tests getrennt ausgewiesen oder der GPU-Benchmark als nicht ausführbar markiert.

### 7. Benchmark-Kandidaten und Qualitätsgates

Die Vorauswahl aus `docs/research/3d-generation-and-ai-rigging.md` ist Ausgangspunkt, keine pauschale Installationsfreigabe:

- TripoSR: vorhandener CPU-fähiger Referenz-/Fallbackpfad.
- TRELLIS.2: High-End-Bild-zu-3D-Kandidat; offizielle Hardware- und Plattformanforderungen vor Installation erneut validieren.
- TRELLIS: optionaler Vergleichskandidat.
- Step1X-3D: Kandidat nach Prüfung von Hardware, Checkpoints, Abhängigkeiten und Lizenzen.
- SkinTokens/TokenRig: Rigging-Kandidat; Checkpoint, Lizenz, Hardware und Importpfad separat prüfen.

Jeder Adapter besitzt ein eigenes Abhängigkeitsprofil und eigene Voraussetzungen. `--all` installiert nicht blind alle Modelle; nur explizit freigegebene und hardwaregeeignete Adapter werden berücksichtigt.

Bewertung bleibt in getrennten Dimensionen:

1. Referenztreue: Silhouette, Proportionen, Gesicht, Pfoten/Hände, Schweif und Details;
2. Mehransicht/Rückseite: Konsistenz und Kennzeichnung geschätzter bzw. verdeckter Bereiche;
3. Geometrie: Mesh-/Primitive-/Vertex-/Face-Struktur, Normalen, geschlossene Bereiche und getrennte Bauteile;
4. Material: UV, Texturen, PBR-Maps und saubere Oberflächenlayer;
5. Rigging: Joint-Hierarchie, stabile IDs, Skinning-Gewichte und Pose-/Move-Deformation;
6. Morph: Vertex-/Face-Korrespondenz oder quantitativ geprüfte Transferabbildung;
7. Betrieb: Setup, Modellladezeit, Inferenzzeit, Exportzeit, RAM/VRAM, Fehler und Reproduzierbarkeit;
8. Lizenz: Modell-, Checkpoint- und Abhängigkeitslizenzen.

### Vertex-Identitätsvertrag (Paarbenchmark)

Das aktuelle experimentelle JSON-Extras-Format liegt auf jedem GLTF-Mesh-Primitive unter `extras.pakachiVertexIdentity`: `{ namespace: string, ids: number[] }`. Namespace nicht leer, IDs sichere ganzzahlige JavaScript-Zahlen, eindeutig innerhalb des Primitive, Anzahl gleich POSITION.count. Reihenfolge der IDs entspricht der POSITION-Reihenfolge. Ein übereinstimmender Namespace behauptet gemeinsame Herkunft und muss vom Produzenten über beide Formen hinweg stabil vergeben werden; unabhängig erzeugte oder nachträglich erfundene IDs sind keine belastbare Evidenz. IDs dürfen bei Sortierung mitwandern. Mehrere Primitive werden derzeit nach Reihenfolge gepaart; Umordnung ist nicht unterstützt. Fehlende/ungültige Daten oder fremder Namespace ergeben unknown, abweichende ID-Mengen im gemeinsamen Namespace false. Mapped topology ist nur bei erfolgreicher ID-Bijection und lesbaren Indizes auswertbar. Der Vergleich prüft deklarierte Struktur, nicht die Wahrhaftigkeit des Produzenten, visuelle Referenztreue, Deformation oder Morph-Freigabe. Dieses Format ist ein experimenteller Benchmark-Vertrag, kein etablierter glTF-Standard und noch keine nachgewiesene Produzentenintegration. Vor produktiver Nutzung sind Produzent, Provenienz und Validierung zu prüfen.

Gleiche 59 Bones beweisen keine Morph-Kompatibilität. Morph wird nur freigegeben, wenn Topologie/Korrespondenz und Zwischenformen separat geprüft sind. Kein Benchmarkscore darf automatisch ein Originalmodell ersetzen.

### 8. Ergebnisse und Berichte

Jeder Lauf erzeugt einen maschinenlesbaren JSON-Bericht und eine menschenlesbare Zusammenfassung. Mindestens festhalten:

- eindeutige Run-ID, Datum/Zeit mit Zeitzone, Host-/VM-Kennzeichnung;
- Git-Commit, Benchmark-Version, Adapter-/Modell-/Checkpoint-Revision;
- Referenzdatei-Hashes und Zuordnung zur Tier- oder Arbeitsform sowie Ansicht;
- Hardware- und Softwareprofil;
- Installations-, Lade-, Inferenz- und Exportzeiten getrennt;
- Peak-/Durchschnitts-RAM und VRAM, soweit zuverlässig messbar;
- Seed, Parameter, Kommandozeile, Exitcode und vollständige Fehler-/Warnungszusammenfassung;
- Ausgabehashes, Dateigrößen, GLB-Strukturdaten und Artefaktpfade;
- Qualitätswerte oder explizit `not measured`; fehlende Werte niemals als Null ausgeben.

Rohdaten und Artefakte werden nicht still überschrieben. Wiederholte Läufe erhalten neue Run-IDs. Ein Vergleich verweist auf konkrete Run-IDs und identische Referenz-/Parameterbedingungen.

### 9. Test- und Abnahmeregeln

- Unit-Tests für Manifestvalidierung, Besitzprüfung, Pfadgrenzen, CLI-Parsing, Zustandsübergänge und Ergebnisformat.
- Installer-/Uninstaller-Tests mit isolierten temporären Verzeichnissen und gemockten Systemwerkzeugen; niemals echte Systempakete oder Modellgewichte in CI installieren.
- Idempotenztests: zweimal installieren, Zustand vergleichen; zweimal deinstallieren, Zustand vergleichen.
- Negativtests: fehlendes/beschädigtes/fremdes Manifest, manipulierte Pfade, fremde Dateien, Abbruch während Installation und unvollständige Komponenten.
- Adaptertests mit kleinen Fixtures oder Mock-Runnern in CI; echte Modellgewichte und GPU-Inferenz nur auf ausdrücklich eingerichteter Zielhardware.
- Ein Benchmark gilt erst als abgeschlossen, wenn Ergebnisdateien, Logs, Hardwareprofil und Exitstatus vorhanden und plausibel sind.
- Visuelle und anatomische Abnahme gegen die offiziellen Originalreferenzen bleibt ein eigener menschlicher Prüfschritt.

## Definition of Done je Arbeitsschritt

Ein Roadmap-Schritt ist nur fertig, wenn sein klar abgegrenzter Umfang implementiert, automatisiert getestet, dokumentiert und – bei Codeänderungen – auf `develop` mit abgeschlossener grüner relevanter CI verifiziert wurde. Keine Commits während CI läuft. Keine Merge-Aktion ohne Freigabe. Danach wird der Punkt aus der Roadmap entfernt und in den Changelog übertragen.
