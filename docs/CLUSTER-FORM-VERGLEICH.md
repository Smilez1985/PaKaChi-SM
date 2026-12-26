# Tier-/Arbeitsform: semantischer Vergleich

Der Vergleich verwendet denselben charakterweiten Anatomie-/Oberflächenkatalog für beide Formen. Er prüft die Manifeststruktur und zählt die zugewiesenen Dreiecke pro stabiler semantischer Part- und Layer-ID.

## Was verglichen wird

- Abdeckung pro semantischem Part und Surface Layer
- Anzahl zugewiesener Dreiecke je Form und Differenz
- Unzugewiesene Dreiecke je Form
- Die konkreten Mesh-IDs je Form als getrennte Inventare
- Optional: bestätigte 2D-Landmarken-zu-3D-Oberflächenkorrespondenzen aus dem Studio-Sidecar, getrennt nach Form sowie pro Anatomie-Part und Surface Layer

## Was ausdrücklich nicht behauptet wird

Mesh-IDs bleiben an das jeweilige 3D-Quellasset gebunden. Gleiche semantische IDs bedeuten daher keine identische Geometrie, keine automatisch gefundene Mesh-Entsprechung und keine Morph-Kompatibilität. Der Bericht ist eine Prüfübersicht für die nächste manuelle Zuordnungs-/Rigging-Stufe, keine automatische Fusion oder Änderung der Cluster-Manifeste.

## Nutzung im Avatar-Studio

Im Bereich „2D-Referenzabdeckung je Form“ werden für Tier- und Arbeitsform jeweils Bildreferenz und Cluster-Manifest geladen. Optional kann pro Form der aus dem Studio exportierte Landmarken-Korrespondenz-Sidecar ergänzt werden. Die gemeinsame Referenz-Avatar-ID sowie die beiden Form-IDs müssen ausdrücklich eingetragen werden. Der Bericht prüft die Quellhashes, Form-/Avatarbindung, Landmarkenmetadaten, Mesh-IDs und Dreiecksgrenzen und zeigt die Anzahl der bestätigten Korrespondenzen sowie noch nicht zugeordnete Referenz-Landmarken.

Die bestätigten Sidecar-Belege werden zusätzlich pro Anatomie-Part und Surface Layer gezählt, damit offene Bereiche der manuellen Zuordnung sichtbar werden. Der Sidecar-Abgleich lädt die Live-Geometrie nicht erneut. Er bestätigt daher nicht, dass die gespeicherten Oberflächenpunkte noch mit einem aktuell geöffneten Modell übereinstimmen. „Referenz + Mesh“ zeigt nur gemeinsame semantische IDs. Der Bericht ist lokal und read-only; er erzeugt oder verändert keine Zuordnungen.
