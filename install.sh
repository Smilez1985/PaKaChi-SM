#!/usr/bin/env bash
set -Eeuo pipefail
ask(){ local a; read -r -p "$1 [J/n] " a || true; [[ -z "$a" || "$a" =~ ^([jJyY]|ja|yes)$ ]]; }
fail(){ echo "FEHLER: $*" >&2; exit 1; }
echo 'PaKaChi-SM – lokaler Linux-Installer'
default="$HOME/.local/opt/PaKaChi-SM";read -r -p "Installationsort [$default]: " dest || true;dest="${dest:-$default}";mkdir -p "$dest";dest="$(cd "$dest" && pwd)"
ask "Fehlende Komponenten installieren und PaKaChi unter $dest einrichten?" || exit 0
install_pkgs(){ if [[ $EUID -eq 0 ]];then "$@";else command -v sudo >/dev/null || fail 'sudo fehlt';sudo "$@";fi; }
if ! command -v git >/dev/null || ! command -v python3 >/dev/null || ! python3 -c 'import sys;raise SystemExit(sys.version_info < (3,10))' 2>/dev/null || ! command -v gcc >/dev/null || ! command -v g++ >/dev/null || ! command -v make >/dev/null;then
 if [[ -f /etc/debian_version ]] && command -v apt-get >/dev/null;then ask 'Git, Python 3, venv, Compiler und Header mit apt installieren?'||fail 'Systemabhängigkeiten fehlen';install_pkgs apt-get -y install git python3 python3-venv python3-dev build-essential curl
 elif [[ -f /etc/fedora-release ]] && command -v dnf >/dev/null;then ask 'Git, Python 3, Compiler und Header mit dnf installieren?'||fail 'Systemabhängigkeiten fehlen';install_pkgs dnf -y install git python3 python3-pip python3-devel gcc gcc-c++ make curl
 elif [[ -f /etc/arch-release ]] && command -v pacman >/dev/null;then ask 'Git, Python und Compiler mit pacman installieren?'||fail 'Systemabhängigkeiten fehlen';install_pkgs pacman -S --needed --noconfirm git python python-pip base-devel curl
 else fail 'Nicht unterstützte Distribution. Benötigt: Git, Python >=3.10 mit venv, Compiler und curl.';fi
fi
command -v git >/dev/null||fail 'Git fehlt';python3 -c 'import sys;assert sys.version_info >= (3,10)'||fail 'Python >=3.10 benötigt'
node_ok=false;if command -v node >/dev/null;then major="$(node -p 'Number(process.versions.node.split(".")[0])')";[[ $major -ge 24 ]]&&node_ok=true;fi
if [[ $node_ok != true ]];then arch="$(uname -m)";case "$arch" in x86_64) na=x64;;aarch64|arm64) na=arm64;;*) fail "Architektur nicht unterstützt: $arch";;esac
 nd="$HOME/.local/opt/node-v24";tmp="$(mktemp -d)";trap 'rm -rf "$tmp"' EXIT;base='https://nodejs.org/dist/latest-v24.x';curl -fsSL "$base/SHASUMS256.txt" -o "$tmp/sums";file="$(awk '/linux-'"$na"'\.tar\.xz$/ {print $2;exit}' "$tmp/sums")";[[ -n $file ]]||fail 'Node.js-Archiv nicht gefunden';curl -fsSL "$base/$file" -o "$tmp/$file";want="$(awk -v f="$file" '$2==f{print $1}' "$tmp/sums")";got="$(sha256sum "$tmp/$file"|awk '{print $1}')";[[ $want == "$got" ]]||fail 'Node.js-Prüfsumme ungültig';mkdir -p "$nd";tar -xJf "$tmp/$file" -C "$tmp";rm -rf "$nd"/*;cp -a "$tmp/${file%.tar.xz}/." "$nd/";mkdir -p "$HOME/.local/bin";ln -sfn "$nd/bin/node" "$HOME/.local/bin/node";ln -sfn "$nd/bin/npm" "$HOME/.local/bin/npm";export PATH="$HOME/.local/bin:$nd/bin:$PATH";fi
command -v npm >/dev/null||fail 'npm fehlt'
src="$(cd "$(dirname "${BASH_SOURCE[0]}")"&&pwd)";if [[ -f "$src/package.json" && "$src" == "$dest" ]];then app="$src";elif [[ -f "$dest/package.json" ]];then app="$dest";echo 'Bestehende Installation wird ohne Überschreiben lokaler Dateien wiederverwendet.';else [[ -z "$(find "$dest" -mindepth 1 -maxdepth 1 -print -quit)" ]]||fail 'Zielordner nicht leer';git clone --branch develop --depth 1 https://github.com/Smilez1985/PaKaChi-SM.git "$dest";app="$dest";fi
trip="$app/tools/TripoSR";venv="$trip/.venv";if [[ ! -f "$trip/run.py" ]];then [[ ! -d "$trip" || -z "$(find "$trip" -mindepth 1 -maxdepth 1 -print -quit)" ]]||fail 'TripoSR-Ordner ist kein gültiges Repository';git clone --depth 1 https://github.com/VAST-AI-Research/TripoSR.git "$trip";fi
[[ -x "$venv/bin/python" ]]||python3 -m venv "$venv";tp="$venv/bin/python";"$tp" -m pip install --upgrade pip setuptools wheel
if ! "$tp" -c 'import torch' >/dev/null 2>&1;then echo 'Installiere PyTorch CPU-Build (lokal, ohne Cloud/Tokens).';"$tp" -m pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu;fi
"$tp" -m pip install -r "$trip/requirements.txt";"$tp" -c 'import torch,tsr;print("TripoSR bereit; PyTorch",torch.__version__,"CUDA:",torch.cuda.is_available())'
(cd "$app"&&npm ci&&npm run build)
mkdir -p "$HOME/.local/bin" "$HOME/.local/share/applications";launcher="$HOME/.local/bin/pakachi-sm";printf '#!/usr/bin/env bash\ncd %q\nexec npm run local -- --open\n' "$app" > "$launcher";chmod +x "$launcher";cat > "$HOME/.local/share/applications/pakachi-sm.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=PaKaChi-SM
Comment=Lokaler Avatar Player und Studio
Exec=$launcher
Terminal=true
Categories=Graphics;Development;
EOF
chmod +x "$HOME/.local/share/applications/pakachi-sm.desktop"
echo "PaKaChi installiert: $app; TripoSR: $trip";if ask 'PaKaChi jetzt starten?';then "$launcher";fi
