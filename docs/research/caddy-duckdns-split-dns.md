# Caddy, DuckDNS und optionale Proxy-Anbindung

Stand: 2026-12-27

## Begriffe sauber trennen

- **Caddy** ist ein eigenständiger Webserver/Reverse Proxy. Er kann auf einem separaten Gerät im LAN laufen. PaKaChi benötigt und installiert Caddy nicht.
- **DuckDNS** ist ein externer Dynamic-DNS-Dienst: Ein Client aktualisiert den öffentlichen DNS-Eintrag, wenn sich die öffentliche IP ändert. Das ist weder ein Caddy-Server noch eine PaKaChi-Komponente.
- **Caddy-DuckDNS-Modul** (dns.providers.duckdns) ist ein optionales, nicht standardmäßig enthaltenes Caddy-DNS-Provider-Modul für ACME DNS-01-Challenges. Es erfordert einen entsprechend gebauten Caddy und einen DuckDNS-Token. Es ist nicht erforderlich, um mit Caddy auf einen internen HTTP-Upstream zu reverse-proxyen.
- **Split DNS / Split-Horizon DNS** ist vermutlich der gesuchte Begriff für die lokale DNS-Anpassung: derselbe Hostname löst im LAN auf die private IP des Reverse Proxys auf, extern dagegen auf die öffentliche IP. Das ist keine DNS-Rebinding-Ausnahme.
- **DNS-Rebinding-Schutz** ist dagegen eine Sicherheitsfunktion, die verdächtige DNS-Antworten blockieren kann. Eine pauschale Deaktivierung ist nicht die Lösung.

## Optionaler Aufbau mit Caddy auf Raspberry Pi

1. PaKaChi läuft auf dem PC und bleibt lokal vollständig nutzbar.
2. Falls der Betreiber Fern-/LAN-Zugriff über den vorhandenen Proxy möchte, wird der PaKaChi-Dienst bewusst an einer LAN-Schnittstelle erreichbar gemacht (nicht nur 127.0.0.1).
3. Der vorhandene Caddy auf dem Raspberry Pi proxyt zu http://<LAN-IP-des-PCs>:<PaKaChi-Port>. 127.0.0.1 als Upstream wäre falsch, weil es auf den Raspberry Pi selbst zeigt.
4. Firewall am PC erlaubt diesen Listener nur vom Raspberry Pi bzw. dem ausdrücklich benötigten Netz.
5. Die externe DNS-Auflösung (z. B. DuckDNS) und Routerweiterleitung bleiben unverändert in der Verantwortung des Betreibers.
6. Für lokalen Zugriff auf denselben Hostnamen kann Split DNS den Namen im LAN direkt auf die LAN-IP des Raspberry Pi auflösen. Alternativ kann NAT Reflection/Hairpin NAT am Router genutzt werden; Split DNS ist in der Regel direkter.
7. Keine Installation, Änderung oder Reload von Caddy, DNS-Client, Router oder Zertifikatsverwaltung durch PaKaChi.

**Wichtig:** Das aktuell dokumentierte generierte Caddy-Beispiel hat standardmäßig 127.0.0.1:8787; für einen Proxy auf einem anderen Rechner muss ausdrücklich die PC-LAN-IP als Upstream gesetzt werden. Ebenso muss der PaKaChi-Listener für diesen Zugriff passend auf LAN-Bindung gestellt werden. Ein lokaler Default darf nicht stillschweigend als netzwerkfähiger Remote-Aufbau verkauft werden.

## Quellen

- DuckDNS erklärt selbst DDNS und die regelmäßige Aktualisierung der öffentlichen IP: https://www.duckdns.org/why.jsp
- Caddy reverse_proxy Upstream-Adressen und lokale Ziele: https://caddyserver.com/docs/caddyfile/directives/reverse_proxy
- Caddy DNS-01 ist ein separater ACME-Challenge-Typ und nicht standardmäßig aktiviert: https://caddyserver.com/docs/json/apps/tls/automation/policies/issuers/acme/challenges/dns
- Caddy-DuckDNS-Modul und Build-Anforderung (xcaddy): https://github.com/caddy-dns/duckdns
- Split DNS und interne Host-Overrides statt NAT Reflection: https://docs.netgate.com/pfsense/en/latest/recipes/port-forwards-from-local-networks.html

## Umsetzungskonsequenz für PaKaChi

PaKaChi muss lokalen Vollbetrieb als Standard garantieren. Proxy-Integration bleibt eine optionale Dokumentation/Manuelle Konfiguration. UI darf keine Pflichtinstallation, automatische Caddy-Änderung, DuckDNS-Registrierung, DNS-Rebinding-Ausnahme oder Routerkonfiguration suggerieren. Für externe Proxy-Anbindung müssen LAN-Bindung, Upstream-Adresse und Firewall explizit und getrennt erklärt werden.
