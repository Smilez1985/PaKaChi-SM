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

Der Adapter `scripts/hardware-probe-adapter.mjs` nutzt die gebündelte Schema-2-Probe unter `scripts/vendor/LLM_Cross-Compiler_Framework/hardware_probe.py` (mit Upstream-Lizenz-/Attributionshinweis). Eine ausdrücklich konfigurierte externe Framework-Probe wird ebenfalls unterstützt. Die Hardware-Erkennung funktioniert dadurch auch ohne separat installiertes Cross-Compiler-Framework und läuft ohne Shell, Netzwerk oder Installationsschritte. `install.ps1` und `install.sh` rufen den Adapter im lokalen TripoSR-Modus auf und zeigen CPU, System-RAM, GPU, dedizierten VRAM sowie die Hardwareempfehlung an. Für CUDA werden mindestens 6 GiB dedizierter und aktuell freier NVIDIA-VRAM verlangt; System-RAM wird niemals dazugerechnet. Bei fehlender Probe oder nicht ausreichender GPU bleibt der lokale CPU-Pfad verfügbar und wird ausdrücklich als langsamer gekennzeichnet. Die Adapter-Regression prüft auch den Fall einer 8-GiB-GPU mit weniger als 6 GiB freiem VRAM. Die automatische Auswahl/Installation einer kompatiblen CUDA-PyTorch-Variante ist noch offen; aktuell wird weiterhin der CPU-Build installiert. `scripts/installer-state.mjs` speichert die Backendwahl atomar und ohne API-Schlüssel; `discoverLocalTripoSR()` kann einen konfigurierten externen TripoSR-Pfad verwenden und unterdrückt die lokale Erkennung bei gewähltem API-Backend. Die Studio-Umschaltung und vollständige Windows-/Linux-Installer-Regressionen sind in `docs/ROADMAP.md` offen. Auf Windows setzt die automatische Installation fehlender Basiswerkzeuge `winget` voraus. Linux benötigt eine unterstützte Distribution und Berechtigungen zur Installation der fehlenden Systempakete.

## Wiederholte Ausführung

Die Skripte prüfen vorhandene Werkzeuge, Repositorys und virtuelle Umgebungen und verwenden erkannte Installationen erneut. Node-Abhängigkeiten werden über den SHA-256-Hash von `package-lock.json`, die Node-Hauptversion und `node_modules/.package-lock.json` erkannt; `npm ci` läuft nur bei fehlendem/ungültigem Bestand oder geänderter Lockdatei/Node-Hauptversion. Die Backendwahl wird atomar gespeichert; ein Wechsel `api` → `local` durch erneuten Installer-Aufruf entfernt weder API-Profilmetadaten noch lokale TripoSR-Dateien. Ein vorhandener PaKaChi-Zielordner mit `package.json` wird wiederverwendet; lokale Quelldateien werden nicht automatisch durch einen Git-Pull überschrieben. Ein fremdes TripoSR-Repository wird nur gelesen; die von PaKaChi verwaltete virtuelle Umgebung liegt separat. Fehlende TripoSR-Module lösen die Requirements-Installation aus, ein vollständig importierbares Environment wird nicht bei jedem Lauf erneut mit pip verändert. Bei einem unvollständigen oder fremden TripoSR-Zielordner bricht der Installer ab, statt Dateien zu löschen.
