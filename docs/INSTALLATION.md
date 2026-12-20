# PaKaChi-SM lokal installieren

## Windows

PowerShell im Verzeichnis der heruntergeladenen PaKaChi-SM-Quellen öffnen und ausführen:

```powershell
Set-ExecutionPolicy -Scope Process Bypass
.\install.ps1
```

Das Skript fragt den Zielordner und die Zustimmung zur Installation fehlender Komponenten ab. Es verwendet vorhandenes Git, Node.js (Version 24 oder neuer) und Python (Version 3.10 oder neuer); fehlende Komponenten werden über `winget` installiert. Danach wird das Repository bei Bedarf geklont, TripoSR lokal unter `tools/TripoSR` eingerichtet, eine isolierte `.venv` angelegt, PyTorch als CPU-Build und die offiziellen TripoSR-Requirements installiert. `npm ci` und `npm run build` prüfen die PaKaChi-Anwendung. Eine Desktop-Verknüpfung startet den lokalen Player und öffnet den Browser.

## Linux

Im Verzeichnis der heruntergeladenen Quellen:

```bash
chmod +x install.sh
./install.sh
```

Unterstützt werden derzeit Debian/Ubuntu (`apt`), Fedora (`dnf`) und Arch Linux (`pacman`). Fehlende Systempakete werden nach Zustimmung über den erkannten Paketmanager installiert. Node.js 24 wird bei Bedarf verifiziert über die SHA-256-Prüfsumme von nodejs.org geladen und benutzerspezifisch unter `~/.local/opt` abgelegt. TripoSR und PaKaChi werden wie unter Windows lokal eingerichtet. Der Installer erstellt einen `.desktop`-Eintrag und `~/.local/bin/pakachi-sm`.

## Kosten und Datenfluss

TripoSR wird aus dem öffentlichen Open-Source-Repository `https://github.com/VAST-AI-Research/TripoSR` bezogen. Die Installation benötigt Internetzugriff für Quellcode, Python-Pakete und PyTorch. Beim ersten TripoSR-Lauf werden die Modellgewichte aus dem Hugging-Face-Modell-Repository lokal geladen. Die Inferenz läuft anschließend lokal; dieser Installationspfad verwendet weder einen kostenpflichtigen Tripo-Onlineanbieter noch Tokens oder einen Cloud-Generierungs-Fallback. Eingabebilder werden vom Installer nicht hochgeladen.

## Hardware und Grenzen des ersten Installer-Stands

Der erste Bootstrap installiert absichtlich den PyTorch-CPU-Build, damit die Einrichtung nicht von einer bestimmten NVIDIA-/CUDA-Kombination abhängt. Das ist kompatibel, aber bei der Inferenz deutlich langsamer. Die Generierungs-CLI erkennt inzwischen die PaKaChi-verwaltete TripoSR-Installation unter `tools/TripoSR` samt virtueller Umgebung und wählt bei `--device auto` CUDA, falls im installierten PyTorch verfügbar, andernfalls CPU.

Ein erster Adapter `scripts/hardware-probe-adapter.mjs` kann das Schema-2-Ergebnis des vorhandenen `LLM_Cross-Compiler_Framework/scripts/hardware_probe.py` auslesen. Er sucht nur an ausdrücklich konfigurierten bzw. eng begrenzten Standardorten und führt die Probe ohne Shell, Netzwerk oder Installationsschritte aus. Die Hardwarebewertung unterscheidet System-RAM von dediziertem GPU-VRAM; die rund 6 GiB sind ein GPU-VRAM-Richtwert für den üblichen TripoSR-GPU-Betrieb, keine 6-GiB-System-RAM-Anforderung. `scripts/installer-state.mjs` speichert inzwischen die Backendwahl atomar und ohne API-Schlüssel; `discoverLocalTripoSR()` kann einen konfigurierten externen TripoSR-Pfad verwenden und unterdrückt die lokale Erkennung bei gewähltem API-Backend. **Diese neuen Bausteine sind derzeit noch nicht in `install.ps1`/`install.sh` verdrahtet und wählen noch keine PyTorch-/CUDA-Variante aus.** Der aktuelle Installer installiert weiterhin den CPU-Build und richtet TripoSR unabhängig von einer expliziten Backendwahl ein. Diese Lücken, der lokale/API-Wechsel und automatisierte Windows-/Linux-Installer-Regressionen sind in `docs/ROADMAP.md` offen. Auf Windows setzt die automatische Installation fehlender Basiswerkzeuge `winget` voraus. Linux benötigt eine unterstützte Distribution und Berechtigungen zur Installation der fehlenden Systempakete.

## Wiederholte Ausführung

Die Skripte prüfen vorhandene Werkzeuge, Repositorys und virtuelle Umgebungen und verwenden erkannte Installationen erneut. `pip install` und `npm ci` gleichen Paketstände erneut ab. Ein vorhandener PaKaChi-Zielordner mit `package.json` wird wiederverwendet; lokale Quelldateien werden nicht automatisch durch einen Git-Pull überschrieben. Bei einem unvollständigen oder fremden TripoSR-Zielordner bricht der Installer ab, statt Dateien zu löschen.
