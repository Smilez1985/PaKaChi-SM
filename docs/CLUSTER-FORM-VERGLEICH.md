# Tier-/Arbeitsform: semantischer Vergleich

Der Vergleich verwendet denselben charakterweiten Anatomie-/Oberflächenkatalog für beide Formen. Er prüft die Manifeststruktur und zählt die zugewiesenen Dreiecke pro stabiler semantischer Part- und Layer-ID.

## Was verglichen wird

- Abdeckung pro semantischem Part und Surface Layer
- Anzahl zugewiesener Dreiecke je Form und Differenz
- Unzugewiesene Dreiecke je Form
- Die konkreten Mesh-IDs je Form als getrennte Inventare

## Was ausdrücklich nicht behauptet wird

Mesh-IDs bleiben an das jeweilige 3D-Quellasset gebunden. Gleiche semantische IDs bedeuten daher keine identische Geometrie, keine automatisch gefundene Mesh-Entsprechung und keine Morph-Kompatibilität. Der Bericht ist eine Prüfübersicht für die nächste manuelle Zuordnungs-/Rigging-Stufe, keine automatische Fusion oder Änderung der Cluster-Manifeste.

## Nutzung im Avatar-Studio

Im Bereich „2D-Referenzabdeckung je Form“ werden für Tier- und Arbeitsform jeweils das Bildreferenz-Dokument und das zugehörige Cluster-Manifest geladen. Die gemeinsame Referenz-Avatar-ID sowie die beiden Form-IDs müssen ausdrücklich eingetragen werden. Das Studio prüft die Bindung an den gemeinsamen Charakterkatalog und zeigt pro Part und Layer die bestätigten Referenzregionen, Ansichten, Posen, Mesh-IDs und Topologieabdeckung.

Der Bericht ist lokal und read-only. „Referenz + Mesh“ zeigt das Vorhandensein beider Evidenzarten unter derselben semantischen ID, nicht die geometrische Übereinstimmung. Eine echte Landmarken-zu-Oberflächen-Korrespondenz muss weiterhin separat geprüft und bestätigt werden.
