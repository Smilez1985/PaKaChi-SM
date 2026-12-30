# PaKaChi-SM lokal installieren

## Windows

PowerShell im Verzeichnis der heruntergeladenen PaKaChi-SM-Quellen öffnen und ausführen:

```powershell
Set-ExecutionPolicy -Scope Process Bypass
.\install.ps1
```

Das Skript fragt den Zielordner und die Zustimmung zur Einrichtung ab. Git und Node.js (Version 24 oder neuer) werden unabhängig vom gewählten TripoSR-Backend geprüft; Python wird nur für lokale Inferenz benötigt. Die Backendwahl `local` oder `api` wird in `.pakachi/installer-state.json` gespeichert und bei erneutem Aufruf als Standard vorgeschlagen. Bei `api` wird weder Python noch TripoSR installiert oder verändert. Bei `local` kann ein bereits vorhandenes TripoSR-Repository angegeben werden; andernfalls wird das offizielle Repository nach `tools/TripoSR` geklont. Die isolierte Python-Umgebung liegt getrennt davon unter `.pakachi/venvs/triposr`, sodass ein externes TripoSR-Repository nicht durch PaKaChi überschrieben wird. Eine Desktop-Verknüpfung startet den lokalen Player und öffnet den Browser.

## Linux

Im Verzeichnis der heruntergeladenen Quellen:

```bash
chmod +x install.sh
./install.sh
```

Unterstützt werden derzeit Debian/Ubuntu (`apt`), Fedora (`dnf`) und Arch Linux (`pacman`). Fehlende Systempakete werden nach Zustimmung über den erkannten Paketmanager installiert. Node.js 24 wird bei Bedarf verifiziert über die SHA-256-Prüfsumme von nodejs.org geladen und benutzerspezifisch unter `~/.local/opt` abgelegt. Die Backendwahl und lokale TripoSR-Erkennung funktionieren wie unter Windows; bei `api` wird keine Python-Umgebung angelegt. Der Installer erstellt einen `.desktop`-Eintrag und `~/.local/bin/pakachi-sm`.

## Kosten und Datenfluss

TripoSR wird aus dem öffentlichen Open-Source-Repository `https://github.com/VAST-AI-Research/TripoSR` bezogen. Die Installation benötigt Internetzugriff für Quellcode, Python-Pakete und PyTorch. Beim ersten TripoSR-Lauf werden die Modellgewichte aus dem Hugging-Face-Modell-Repository lokal geladen. Die Inferenz läuft anschließend lokal; dieser Installationspfad verwendet weder einen kostenpflichtigen Tripo-Onlineanbieter noch Tokens oder einen Cloud-Generierungs-Fallback. Eingabebilder werden vom Installer nicht hochgeladen.

## Hardware und Grenzen des ersten Installer-Stands

Wenn im verwalteten TripoSR-Python-Environment noch kein PyTorch vorhanden ist, installiert der aktuelle Bootstrap zunächst den CPU-Build. Eine bereits vorhandene PyTorch-Installation wird wiederverwendet. Eine automatische Auswahl/Installation passender CUDA- oder anderer GPU-Runtimes ist noch nicht implementiert.

Die Hardware-Probe liegt vollständig eigenständig unter `scripts/hardware/probe.py` und benötigt ausschließlich die Python-Standardbibliothek. `scripts/hardware-probe-adapter.mjs` akzeptiert ausschließlich dieses lokale Skript; es gibt keine externen Suchpfade oder Framework-Abhängigkeiten. Beide Installer erfassen das Hardware-Inventar früh unter `.pakachi/hardware/inventory.json`, bevor Node.js/npm und die übrigen Anwendungsabhängigkeiten eingerichtet werden. Die Erkennung trennt System-RAM und dedizierten GPU-VRAM; fehlende Messwerte bleiben unbekannt und führen zum sicheren CPU-Fallback. Die CUDA-Auswahl und automatische Installation einer passenden CUDA-PyTorch-Variante bleiben separat offen. Auf Windows setzt die automatische Installation fehlender Basiswerkzeuge `winget` voraus. Linux benötigt eine unterstützte Distribution und Berechtigungen zur Installation der fehlenden Systempakete.

## Wiederholte Ausführung

Die Skripte prüfen vorhandene Werkzeuge, Repositorys und virtuelle Umgebungen und verwenden erkannte Installationen erneut. Node-Abhängigkeiten werden über den SHA-256-Hash von `package-lock.json`, die Node-Hauptversion und `node_modules/.package-lock.json` erkannt; `npm ci` läuft nur bei fehlendem/ungültigem Bestand oder geänderter Lockdatei/Node-Hauptversion. Die Backendwahl wird atomar gespeichert; ein Wechsel `api` → `local` durch erneuten Installer-Aufruf entfernt weder API-Profilmetadaten noch lokale TripoSR-Dateien. Ein vorhandener PaKaChi-Zielordner mit `package.json` wird wiederverwendet; lokale Quelldateien werden nicht automatisch durch einen Git-Pull überschrieben. Ein fremdes TripoSR-Repository wird nur gelesen; die von PaKaChi verwaltete virtuelle Umgebung liegt separat. Fehlende TripoSR-Module lösen die Requirements-Installation aus, ein vollständig importierbares Environment wird nicht bei jedem Lauf erneut mit pip verändert. Bei einem unvollständigen oder fremden TripoSR-Zielordner bricht der Installer ab, statt Dateien zu löschen.
