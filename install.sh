#!/usr/bin/env bash
set -Eeuo pipefail
ask(){ local a; read -r -p "$1 [J/n] " a || true; [[ -z "$a" || "$a" =~ ^([jJyY]|ja|yes)$ ]]; }
fail(){ echo "FEHLER: $*" >&2; exit 1; }
install_pkgs(){ if [[ $EUID -eq 0 ]];then "$@";else command -v sudo >/dev/null || fail 'sudo fehlt';sudo "$@";fi; }
echo 'PaKaChi-SM – lokaler Linux-Installer'
default="$HOME/.local/opt/PaKaChi-SM"
read -r -p "Installationsort [$default]: " dest || true
dest="${dest:-$default}"
mkdir -p "$dest"
dest="$(cd "$dest" && pwd)"
ask "PaKaChi unter $dest einrichten bzw. aktualisieren?" || exit 0

if ! command -v git >/dev/null;then
 if [[ -f /etc/debian_version ]] && command -v apt-get >/dev/null;then ask 'Git mit apt installieren?'||fail 'Git fehlt';install_pkgs apt-get -y install git
 elif [[ -f /etc/fedora-release ]] && command -v dnf >/dev/null;then ask 'Git mit dnf installieren?'||fail 'Git fehlt';install_pkgs dnf -y install git
 elif [[ -f /etc/arch-release ]] && command -v pacman >/dev/null;then ask 'Git mit pacman installieren?'||fail 'Git fehlt';install_pkgs pacman -S --needed --noconfirm git
 else fail 'Git fehlt; bitte manuell installieren.';fi
fi
src="$(cd "$(dirname "${BASH_SOURCE[0]}")"&&pwd)"
if [[ -f "$src/package.json" && "$src" == "$dest" ]];then app="$src"
elif [[ -f "$dest/package.json" ]];then app="$dest";echo 'Bestehende PaKaChi-Installation wird wiederverwendet; kein automatischer git pull.'
else
 [[ -z "$(find "$dest" -mindepth 1 -maxdepth 1 -print -quit)" ]]||fail 'Zielordner nicht leer'
 git clone --branch develop --depth 1 https://github.com/Smilez1985/PaKaChi-SM.git "$dest";app="$dest"
fi
# Early hardware bootstrap: the bundled probe uses only Python's standard library.
hardware_dir="$app/.pakachi/hardware"
mkdir -p "$hardware_dir"
probe_script="$app/scripts/hardware/probe.py"
if ! command -v python3 >/dev/null || ! python3 -c 'import sys;raise SystemExit(sys.version_info < (3,8))' 2>/dev/null;then
 if [[ -f /etc/debian_version ]] && command -v apt-get >/dev/null;then ask 'Python 3 für die Hardware-Probe mit apt installieren?'||fail 'Python 3 fehlt';install_pkgs apt-get -y install python3
 elif [[ -f /etc/fedora-release ]] && command -v dnf >/dev/null;then ask 'Python 3 für die Hardware-Probe mit dnf installieren?'||fail 'Python 3 fehlt';install_pkgs dnf -y install python3
 elif [[ -f /etc/arch-release ]] && command -v pacman >/dev/null;then ask 'Python 3 für die Hardware-Probe mit pacman installieren?'||fail 'Python 3 fehlt';install_pkgs pacman -S --needed --noconfirm python
 else fail 'Python 3 fehlt; bitte vor der Installation bereitstellen.';fi
fi
if [[ -f "$probe_script" ]];then
 if python3 -I "$probe_script" > "$hardware_dir/probe.json.tmp";then mv "$hardware_dir/probe.json.tmp" "$hardware_dir/probe.json";echo 'Hardware-Inventar erfasst.'
 else rm -f "$hardware_dir/probe.json.tmp";echo 'Hardware-Probe fehlgeschlagen; CPU-Fallback bleibt verfügbar.' >&2;fi
else echo 'PaKaChi-Hardware-Probe fehlt; Inventar wird beim nächsten Start erfasst.' >&2;fi
node_ok=false
if command -v node >/dev/null;then major="$(node -p 'Number(process.versions.node.split(".")[0])')";[[ $major -ge 24 ]]&&node_ok=true;fi
if [[ $node_ok != true ]] && ! command -v curl >/dev/null;then
 if [[ -f /etc/debian_version ]] && command -v apt-get >/dev/null;then ask 'curl zum verifizierten Node.js-Download mit apt installieren?'||fail 'curl fehlt';install_pkgs apt-get -y install curl
 elif [[ -f /etc/fedora-release ]] && command -v dnf >/dev/null;then ask 'curl zum verifizierten Node.js-Download mit dnf installieren?'||fail 'curl fehlt';install_pkgs dnf -y install curl
 elif [[ -f /etc/arch-release ]] && command -v pacman >/dev/null;then ask 'curl zum verifizierten Node.js-Download mit pacman installieren?'||fail 'curl fehlt';install_pkgs pacman -S --needed --noconfirm curl
 else fail 'curl fehlt; bitte manuell installieren.';fi
fi
if [[ $node_ok != true ]];then
 arch="$(uname -m)";case "$arch" in x86_64) na=x64;;aarch64|arm64) na=arm64;;*) fail "Node.js-Architektur nicht unterstützt: $arch";;esac
 nd="$HOME/.local/opt/node-v24";tmp="$(mktemp -d)";trap 'rm -rf "$tmp"' EXIT;base='https://nodejs.org/dist/latest-v24.x'
 curl -fsSL "$base/SHASUMS256.txt" -o "$tmp/sums"
 file="$(awk '/linux-'"$na"'\.tar\.xz$/ {print $2;exit}' "$tmp/sums")"
 [[ -n $file ]]||fail 'Node.js-Archiv nicht gefunden'
 curl -fsSL "$base/$file" -o "$tmp/$file"
 want="$(awk -v f="$file" '$2==f{print $1}' "$tmp/sums")";got="$(sha256sum "$tmp/$file"|awk '{print $1}')"
 [[ $want == "$got" ]]||fail 'Node.js-Prüfsumme ungültig'
 mkdir -p "$nd";tar -xJf "$tmp/$file" -C "$tmp";rm -rf "$nd"/*;cp -a "$tmp/${file%.tar.xz}/." "$nd/"
 mkdir -p "$HOME/.local/bin";ln -sfn "$nd/bin/node" "$HOME/.local/bin/node";ln -sfn "$nd/bin/npm" "$HOME/.local/bin/npm";export PATH="$HOME/.local/bin:$nd/bin:$PATH"
fi
command -v npm >/dev/null||fail 'npm fehlt'
node "$app/scripts/hardware/refresh-inventory.mjs" --root "$app" || fail 'Kanonisches Hardware-Inventar konnte nicht aktualisiert werden.'
state_script="$app/scripts/installer-state.mjs";state_file="$app/.pakachi/installer-state.json"
state_json="$(node "$state_script" --file "$state_file" --show)"
stored_backend="$(node -e 'const s=JSON.parse(process.argv[1]);process.stdout.write(s.backend||"")' "$state_json")"
backend="${PAKACHI_BACKEND:-}"
if [[ -z $backend ]];then
 default_backend="${stored_backend:-local}"
 read -r -p "TripoSR-Backend [local/api] [$default_backend]: " answer || true
 backend="${answer:-$default_backend}"
fi
backend="$(printf '%s' "$backend" | tr '[:upper:]' '[:lower:]')"
[[ $backend == local || $backend == api ]]||fail 'Backend muss local oder api sein.'
node "$state_script" --file "$state_file" --backend "$backend"

trip=''
if [[ $backend == local ]];then
 trip="$(node -e 'const s=JSON.parse(process.argv[1]);process.stdout.write(s.tripoRepo||"")' "$state_json")"
 if [[ -z $trip ]];then
  read -r -p 'Pfad zu einer bereits installierten TripoSR-Quelle (leer = PaKaChi richtet sie lokal ein): ' external || true
  trip="${external:-}"
 fi
 if [[ -z $trip ]];then
  trip="$app/tools/TripoSR"
  if [[ ! -f "$trip/run.py" ]];then
   [[ ! -e "$trip" ]]||fail 'TripoSR-Ziel existiert, ist aber kein erkanntes Repository. Dateien werden nicht gelöscht.'
   mkdir -p "$(dirname "$trip")"
   git clone --depth 1 https://github.com/VAST-AI-Research/TripoSR.git "$trip"
  fi
 fi
 [[ -f "$trip/run.py" && -f "$trip/requirements.txt" ]]||fail 'Der angegebene Pfad enthält kein vollständiges TripoSR-Upstream-Repository.'
 node "$state_script" --file "$state_file" --backend local --repo "$trip"
 py=''
 if [[ -x "$trip/.venv/bin/python" ]];then py="$trip/.venv/bin/python"
 elif [[ -n "$(node -e 'const s=JSON.parse(process.argv[1]);process.stdout.write(s.python||"")' "$state_json")" ]];then
  candidate="$(node -e 'const s=JSON.parse(process.argv[1]);process.stdout.write(s.python||"")' "$state_json")"
  [[ -x $candidate ]]&&py="$candidate"
 fi
 if [[ -z $py ]];then
  if ! command -v python3 >/dev/null || ! python3 -c 'import sys;raise SystemExit(sys.version_info < (3,10))' 2>/dev/null;then
   if [[ -f /etc/debian_version ]] && command -v apt-get >/dev/null;then ask 'Python 3.10+, venv, Header und C++-Buildwerkzeuge mit apt installieren?'||fail 'Python/Buildwerkzeuge fehlen';install_pkgs apt-get -y install python3 python3-venv python3-dev build-essential
   elif [[ -f /etc/fedora-release ]] && command -v dnf >/dev/null;then ask 'Python 3, Header und C++-Buildwerkzeuge mit dnf installieren?'||fail 'Python/Buildwerkzeuge fehlen';install_pkgs dnf -y install python3 python3-pip python3-devel gcc gcc-c++ make
   elif [[ -f /etc/arch-release ]] && command -v pacman >/dev/null;then ask 'Python und Buildwerkzeuge mit pacman installieren?'||fail 'Python/Buildwerkzeuge fehlen';install_pkgs pacman -S --needed --noconfirm python python-pip base-devel
   else fail 'Python >=3.10 mit venv und C++-Buildwerkzeuge fehlen.';fi
  fi
  if ! command -v g++ >/dev/null || ! command -v make >/dev/null;then
   if [[ -f /etc/debian_version ]] && command -v apt-get >/dev/null;then ask 'C++-Buildwerkzeuge für native TripoSR-Abhängigkeiten mit apt installieren?'||fail 'C++-Buildwerkzeuge fehlen';install_pkgs apt-get -y install build-essential
   elif [[ -f /etc/fedora-release ]] && command -v dnf >/dev/null;then ask 'C++-Buildwerkzeuge für native TripoSR-Abhängigkeiten mit dnf installieren?'||fail 'C++-Buildwerkzeuge fehlen';install_pkgs dnf -y install gcc gcc-c++ make
   elif [[ -f /etc/arch-release ]] && command -v pacman >/dev/null;then ask 'C++-Buildwerkzeuge für native TripoSR-Abhängigkeiten mit pacman installieren?'||fail 'C++-Buildwerkzeuge fehlen';install_pkgs pacman -S --needed --noconfirm base-devel
   else fail 'C++-Buildwerkzeuge fehlen.';fi
  fi
  venv="$app/.pakachi/venvs/triposr";mkdir -p "$(dirname "$venv")"
  [[ -x "$venv/bin/python" ]]||python3 -m venv "$venv"
  py="$venv/bin/python"
 fi
 [[ -x $py ]]||fail 'TripoSR-Python-Interpreter nicht ausführbar.'
 if ! "$py" -c 'import torch,tsr,rembg,xatlas,torchmcubes,PIL' >/dev/null 2>&1;then
  if ! "$py" -c 'import torch' >/dev/null 2>&1;then "$py" -m pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu;fi
  "$py" -m pip install -r "$trip/requirements.txt"
 fi
 node "$state_script" --file "$state_file" --backend local --repo "$trip" --python "$py"
 echo "Lokales TripoSR bereit bzw. geprüft: $trip"
else
 echo 'API-Backend gewählt. TripoSR wird nicht installiert, verändert oder entfernt; vorhandene lokale Dateien bleiben erhalten.'
fi

dependency_script="$app/scripts/installer-node-dependencies.mjs"
dependency_action="$(node "$dependency_script" --root "$app" --check)"
if [[ $dependency_action == install ]];then
 echo 'Node-Abhängigkeiten fehlen oder package-lock.json/Node-Version hat sich geändert; npm ci wird ausgeführt.'
 (cd "$app"&&npm ci)
 node "$dependency_script" --root "$app" --record
elif [[ $dependency_action == skip ]];then
 echo 'Node-Abhängigkeiten sind unverändert; npm ci wird übersprungen.'
else fail 'Unbekannter Status der Node-Abhängigkeiten.';fi
(cd "$app"&&npm run build)
mkdir -p "$HOME/.local/bin" "$HOME/.local/share/applications"
launcher="$HOME/.local/bin/pakachi-sm"
printf '#!/usr/bin/env bash\ncd %q\nexec npm run local -- --open\n' "$app" > "$launcher";chmod +x "$launcher"
desktop="$HOME/.local/share/applications/pakachi-sm.desktop"
exec_path="$(printf '%s' "$launcher" | sed 's/ /\\ /g')"
cat > "$desktop" <<EOF
[Desktop Entry]
Type=Application
Name=PaKaChi-SM
Comment=Lokaler Avatar Player und Studio
Exec=$exec_path
Terminal=true
Categories=Graphics;Development;
EOF
chmod +x "$desktop"
echo "PaKaChi installiert: $app; TripoSR-Backend: $backend"
if ask 'PaKaChi jetzt starten?';then "$launcher";fi
