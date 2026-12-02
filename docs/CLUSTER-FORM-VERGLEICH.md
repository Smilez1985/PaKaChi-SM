# Tier-/Arbeitsform: semantischer Vergleich

Der Vergleich verwendet denselben charakterweiten Anatomie-/Oberflächenkatalog für beide Formen. Er prüft die Manifeststruktur und zählt die zugewiesenen Dreiecke pro stabiler semantischer Part- und Layer-ID.

## Was verglichen wird

- Abdeckung pro semantischem Part und Surface Layer
- Anzahl zugewiesener Dreiecke je Form und Differenz
- Unzugewiesene Dreiecke je Form
- Die konkreten Mesh-IDs je Form als getrennte Inventare

## Was ausdrücklich nicht behauptet wird

Mesh-IDs bleiben an das jeweilige 3D-Quellasset gebunden. Gleiche semantische IDs bedeuten daher keine identische Geometrie, keine automatisch gefundene Mesh-Entsprechung und keine Morph-Kompatibilität. Der Bericht ist eine Prüfübersicht für die nächste manuelle Zuordnungs-/Rigging-Stufe, keine automatische Fusion oder Änderung der Cluster-Manifeste.

## Referenzevidenz je Form

`createClusterFormReferenceCoverageReport()` verbindet den gemeinsamen semantischen Katalog mit je einem explizit ausgewählten Bildreferenz-Dokument und Cluster-Manifest für Tier- und Arbeitsform. Für jeden stabilen Part- und Layer-Schlüssel werden bestätigte 2D-Landmarken, zugehörige Referenzregionen, Ansichten und Posen sowie die form-lokalen Mesh-IDs und zugewiesenen Dreiecke ausgegeben.

Die vier Zustände unterscheiden fehlende Evidenz, reine Referenzevidenz, reine Mesh-Zuordnung und das gleichzeitige Vorhandensein beider Datentypen. `reference-and-mesh` bedeutet ausdrücklich nur, dass beide Seiten denselben semantischen Schlüssel verwenden. Es ist **keine** bestätigte Landmarken-zu-Dreieck-Korrespondenz und kein geometrischer Vergleich. Dafür bleibt die explizite, vom Nutzer geprüfte Oberflächenzuordnung erforderlich.

Der Bericht ist read-only. Er erzeugt keine Korrespondenzen, verändert keine Manifeste und leitet keine Tiefe oder Rückseitengeometrie aus Pixelkoordinaten ab.
