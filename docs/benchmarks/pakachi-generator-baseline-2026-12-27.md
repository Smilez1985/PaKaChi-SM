# PaKaChi Generator-/Rigging-Benchmark – Baseline 2026-12-27

## Status und Herkunft

Diese Baseline ist eine **Auswertung bereits vorhandener Messdaten**, keine neue Generierung, kein neuer Rigging-Lauf und keine visuelle Referenzabnahme. Quelle: [`pakachi-rigging-2026-11-07.json`](pakachi-rigging-2026-11-07.json), Format `pakachi-character-rigging`, Version 5. Pipeline-SHA-256: `cb22146972091016b945f526b0a18848e2e3ef78f01fed2418309146df4b7dff`.

## Unveränderte Vergleichsartefakte

| Messgröße | Arbeitsform (`humanoid`) | Tierform (`animal`) |
|---|---:|---:|
| Output-SHA-256 | `2ffd6401a1484ea8ad279ed314c5944c0f01034743f0df9795c30a8121f65abd` | `25226f09bbdd02f4ec4e20f013f5585a3816df54dafc447ce308225a68202703` |
| GLB-Bytes | 14.212.880 | 17.813.052 |
| Quell-Vertices | 50.870 | 81.388 |
| Body-Vertices (Manifestfeld) | 49.592 | 80.500 |
| Bones | 59 | 59 |
| Digit-Joints (Manifestfeld) | 14 | 14 |
| Fell-Tufts | 40.425 | 44.009 |
| Entfernte degenerierte Elemente | 9 | 12 |
| Maximale Verschiebung (Manifestwert) | 0,0054231152 | 0,0049941896 |

Die Werte werden unverändert aus dem historischen Manifest übernommen. Insbesondere werden Einheiten, Zählweisen und die Bedeutung der Felder nicht über die dort dokumentierte Herkunft hinaus interpretiert. Diese Hashes kennzeichnen **historische Vergleichsartefakte**; vor einem neuen Lauf müssen die tatsächlich verwendeten Dateien erneut gehasht werden. Abweichende Hashes dürfen nicht als dieselbe Baseline ausgegeben werden.

## Messprotokoll für Kandidaten

1. Offizielle PaKaChi-Referenz je Form mit Quellhash und Abmessungen festhalten. Keine Beschreibung statt Bild als geometrische Referenz verwenden.
2. Für jeden Generator dieselben Eingaben, Formzuordnung und verfügbare Ansichten verwenden. Seed, Modellrevision, Einstellungen, Laufzeit, Hardware, Lizenzstand und Ausgabehash erfassen. Fehlende Ansichten ausdrücklich als fehlend markieren; nicht erfinden.
3. Originalreferenz und Kandidat getrennt speichern. Kandidaten niemals automatisch über die Original-GLBs übernehmen.
4. Geometrie, Material und Rigging getrennt bewerten: Silhouette je verfügbarer Ansicht, anatomische Landmarken, Gesicht/Pfoten/Fell, Bauteiltrennung, UV/PBR, Topologie, Ressourcenbedarf und Importfähigkeit.
5. Rigging auf vorhandenes Skelett und autonom vorhergesagtes Skelett als getrennte Versuche behandeln. Gemeinsame 59-Bone-Struktur, stabile Joint-IDs, Hautgewichte und Pose-Deformation prüfen.
6. Morph-Fähigkeit separat nachweisen: gleiche Vertexzahl, Indexreihenfolge und kompatible Faces oder explizit geprüfte Korrespondenz/Remesh-Transferabbildung. Der Paarbenchmark erkennt nun exakte POSITION-Reihenfolge oder eine eindeutige positionsbasierte Bijektion je Primitive und prüft die Index-Topologie nach Umnummerierung. FLOAT/VEC3-Positionen mit doppelten Koordinaten bleiben bei Umordnung mehrdeutig (`unknown`); andere Accessor-Formate ebenfalls. Auch ein positives Ergebnis beweist weder semantische Landmark-Entsprechung noch kompatible Hautgewichte, UVs oder Deformation. Gleiche Bone-Zahl allein ist kein Morph-Nachweis.
7. Für fehlende Messwerte `not measured` statt `0` verwenden. Technische Importfähigkeit, visuelle Referenztreue und Morph-Kompatibilität nicht zu einer einzigen ungewichteten Erfolgsbehauptung zusammenfassen.
8. Vor Übernahme saubere Front-/Seiten-/Rückansichten, Detailansichten und hashgebundene Artefakte zur menschlichen Referenzabnahme vorlegen.

## Noch nicht nachgewiesen

- Neue Generatorläufe und vergleichbare Kandidatenartefakte.
- Silhouetten-/Landmark-Scores gegen die offiziellen Referenzen für diese historischen Hashes.
- Aktuelle Lizenz-, Hardware- und Laufzeitprüfung der einzelnen Kandidaten.
- Gemeinsame Morph-Topologie und visuelle Freigabe beider Originalformen.

Ein erfolgreicher CI-Lauf oder die historische Bone-Zahl ersetzt keinen dieser Nachweise.
