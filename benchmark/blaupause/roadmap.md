# Benchmark-Roadmap

Nur offene, noch nicht abgeschlossene Benchmark-Arbeiten stehen hier. Fertige Schritte werden entfernt und ausschließlich im [Changelog](changelog.md) festgehalten. Jeder Punkt ist bewusst klein genug, um in einem abgeschlossenen Arbeitsschritt implementiert, getestet und überprüft zu werden.

## Regeln für die Abarbeitung

- Auf `develop` arbeiten; `main` nur für ausdrücklich freigegebene Meilensteine.
- Vor jedem Schritt Branch, Arbeitsstand und CI prüfen. Keine Commits, solange relevante CI läuft.
- Ein Roadmap-Punkt pro Arbeitsschritt. Keine unabhängigen Aufgaben bündeln.
- Nach Codeänderungen passende Tests ausführen und CI vollständig abwarten. Bei roten Läufen Ursache beheben, bevor der nächste Schritt beginnt.
- Dokumentationsänderungen allein erzwingen keine CI.
- Keine Installation oder Änderung auf dem Host, solange der jeweilige Installer-/Manifest-/Uninstaller-Schritt nicht implementiert und getestet ist.
- Keine echten Modellgewichte oder GPU-Inferenz in CI.
- Fertiges sofort aus dieser Roadmap entfernen und mit Datum/Version im Changelog dokumentieren.
- Keine PR-Eröffnung oder Merge ohne sachlichen Meilenstein und ausdrückliche Freigabe.

## Offene Meilensteine

### M1 – Benchmark-CLI-Grundgerüst
- [ ] `benchmark/run.ps1` mit `--help`, `--list`, `--dry-run` und stabilen Exitcodes erstellen. Noch keine Installation und keine Modellstarts.
- [ ] CLI-Parser-Tests für gültige, ungültige und widersprüchliche Optionen ergänzen.

### M2 – Manifest-Kern
- [ ] Versioniertes Manifest-Schema mit Installations-ID, Komponentenstatus, Quellen, Versionen, Hashes und Besitzmerkmalen definieren.
- [ ] Manifest-Library implementieren: atomar schreiben/lesen, Schema validieren und beschädigte/fremde Manifeste fail-closed ablehnen.
- [ ] Unit-Tests für Schema, atomaren Schreibvorgang, Wiederanlauf und ungültige Manifeste ergänzen.

### M3 – Inventarisierung
- [ ] Read-only-Hostinventar für Betriebssystem, Architektur, PowerShell, Python, Node, Git und freien Speicher implementieren.
- [ ] GPU-Inventar über vorhandene Hardware-Probe und optionale `nvidia-smi`-Abfrage ergänzen; System-RAM und VRAM getrennt halten.
- [ ] Hardwareprofil als versioniertes JSON-Artefakt ausgeben und mit Fixtures testen.

### M4 – Idempotenter Installer
- [ ] `benchmark/install.ps1` mit Zielpfad, Adapterauswahl, Vorabprüfung und `--dry-run`-Unterstützung erstellen.
- [ ] Vorhandene kompatible Abhängigkeiten erkennen und im Manifest als wiederverwendet (`installedByThisRun: false`) erfassen.
- [ ] Isolierte Benchmark-Python-Umgebung anlegen und nur ausgewählte fehlende Abhängigkeiten installieren.
- [ ] Installationsmarker, Hash-/Versionsprüfung und sicheren Wiederanlauf nach Abbruch ergänzen.
- [ ] Idempotenztests für Erstinstallation, Wiederholung und Teilabbruch ergänzen.

### M5 – Manifestgebundener Uninstaller
- [ ] `benchmark/uninstall.ps1` erstellen, der vor jeder Aktion Manifest, Installations-ID, kanonische Pfade und Besitzbelege prüft.
- [ ] Ausschließlich durch den Installer neu angelegte Ressourcen entfernen; erkannte/wiederverwendete Komponenten und Ergebnisdaten schützen.
- [ ] Tests für fremde Dateien, Pfad-Traversal, beschädigte Manifeste und wiederholte Deinstallation ergänzen.

### M6 – Ergebnisprotokoll
- [ ] Gemeinsames Run-Schema mit Run-ID, Zeit, Git-Commit, Hardware, Adapter, Parametern, Zeiten, Ressourcen, Status und Artefakt-Hashes definieren.
- [ ] JSON-Bericht und menschenlesbare Zusammenfassung atomar in getrennten Run-Verzeichnissen schreiben.
- [ ] Tests für fehlende Messwerte (`not measured`), Wiederholung ohne Überschreiben und ungültige Ergebnisdaten ergänzen.

### M7 – GLB-Strukturadapter
- [ ] Vorhandenes `scripts/benchmark-generator-glb.mjs` als read-only Adapter aufrufbar machen und dessen Struktur-Fingerprint in das Run-Schema übernehmen.
- [ ] Fixture-basierte Regressionen für ungültige GLBs, Mesh-/Joint-/Materialdaten und Hashes ergänzen.
- [ ] Morph-Kompatibilität ausdrücklich als nicht gemessen ausweisen, solange keine Vertex-/Face-Korrespondenzprüfung implementiert ist. Deklarierte Vertex-IDs und Indexvergleich allein reichen nicht; Produzentenprovenienz und Zwischenformen separat prüfen.
- [ ] GLB-Inspektion für beide vorhandenen PaKaChi-Artefakte ausführen: Identitätsmetadaten, Namespaces, Primitive, Indizes und tatsächliche Evidenz erfassen; fehlende IDs nicht synthetisch ergänzen.
- [ ] Experimentellen ID-Vertrag gegen einen geeigneten Produzentenpfad validieren: stabile gemeinsame Herkunft, IDs beim Export erhalten und umsortierte Primitive sowie unabhängige Kandidaten fail-closed behandeln.

### M8 – TripoSR-Baseline
- [ ] TripoSR-Adapter mit vorhandener Offline-Worker-/Asset-Infrastruktur verbinden; keine zweite Download- oder Gateway-Implementierung schaffen.
- [ ] Adaptervoraussetzungen, CPU-/CUDA-Gerätewahl und Offline-Verhalten read-only prüfen und im Run protokollieren.
- [ ] CLI-Auswahl `--only triposr` und Mock-/Fixture-Tests ergänzen.
- [ ] Ersten echten TripoSR-Lauf auf freigegebener Zielhardware ausführen und beide Originalformen getrennt als Kandidaten protokollieren.

### M9 – Rigging-Benchmark
- [ ] Adaptervertrag für SkinTokens/TokenRig definieren, ohne Modellgewichte automatisch zu laden.
- [ ] Checkpoint-Revision, Lizenz, Hardwareanforderungen und Abhängigkeiten vor Installationsfreigabe maschinenlesbar erfassen.
- [ ] GLB-/Skelett-/Skinning-Ausgabe mit Fixture-Tests und PaKaChi-Joint-Mapping prüfen.
- [ ] Ersten echten Rigging-Lauf auf geeigneter Zielhardware ausführen; Ergebnisse bleiben Review-Kandidaten.

### M10 – Weitere Generatoradapter
- [ ] TRELLIS.2-Adapter mit separat validiertem Linux-/NVIDIA-/VRAM-Profil implementieren.
- [ ] TRELLIS-Adapter nur als ausdrücklich auswählbaren Vergleich ergänzen.
- [ ] Step1X-3D-Adapter erst nach bestätigter Checkpoint-, Lizenz- und Hardwareprüfung implementieren.
- [ ] `--all` nur für ausdrücklich freigegebene und hardwaregeeignete Adapter aktivieren; übersprungene Kandidaten mit Grund protokollieren.

### M11 – Hyper-V-Testumgebung
- [ ] Read-only-Prüfung für Hyper-V-Verfügbarkeit, VM-Zustand, Gastbetriebssystem und PowerShell-Direct-Voraussetzungen implementieren.
- [ ] GPU-Passthrough-Fähigkeit (GPU-P/DDA je nach Host/GPU/Treiber) prüfen, ohne Hostkonfiguration automatisch zu ändern.
- [ ] Optionalen VM-Aufrufpfad mit PowerShell Direct ergänzen; Host- und Gastinventar getrennt speichern.
- [ ] VM-Testlauf mit CPU-Fallback und – falls tatsächlich verfügbar – GPU-Passthrough dokumentieren.

### M12 – Vergleich und Abnahme
- [ ] Vergleichswerkzeug für Run-IDs mit identischen Referenzhashes und Parametern erstellen.
- [ ] Referenztreue, Silhouette/Landmarken, Geometrie, Material, Rigging und Betrieb getrennt darstellen; keine unbegründete Gesamtpunktzahl.
- [ ] Abnahmeprotokoll für Tierform und Arbeitsform gegen die offiziellen Originalreferenzen ergänzen.
- [ ] End-to-End-Wiederholung einschließlich Installieren, erneutem Start ohne Neuinstallation, Benchmark, Ergebnisprüfung und sicherer Deinstallation auf Zielhardware durchführen.
