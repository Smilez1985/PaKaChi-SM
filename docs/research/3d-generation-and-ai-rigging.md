# 3D-Generierung, AI-Rigging und Morph-Korrespondenz

Stand: 2026-12-27. Recherche-/Evaluierungsplan, keine ausgeführten Benchmarks oder Hardwarefreigaben.

## Ziel

Original-PaKaChi: Tier- und Arbeitsform anhand der offiziellen 2D-Referenzen rekonstruieren, nicht anhand bloßer Bildbeschreibungen neu erfinden. Beide Formen getrennt bewerten; Referenzbilder, Ansichten, Ausschnitte und Landmarken versioniert speichern. Gesicht, Pfoten, Fell und mechanische Gelenke haben Vorrang.

## Kandidaten

| Kandidat | Rolle | Prüfziel |
|---|---|---|
| [TRELLIS.2](https://github.com/microsoft/TRELLIS.2) | Bild zu 3D | Geometrie, Material und Detailtreue; Linux/NVIDIA-Ressourcen messen |
| [Direct3D-S2](https://github.com/DreamTechAI/Direct3D-S2) | Bild zu 3D | Qualitäts-/Speichervergleich verschiedener Auflösungen |
| [Step1X-3D](https://github.com/stepfun-ai/Step1X-3D) | Geometrie und Textur | getrennte Stufen und Ressourcenbedarf |
| [TRELLIS](https://github.com/microsoft/TRELLIS) | Baseline | ältere lokale Vergleichsoption |
| [InstantMesh](https://github.com/TencentARC/InstantMesh) | Einzelbild/Multi-View | Rückseitenkonsistenz |
| TripoSR | vorhandener Fallback | CPU-fähiger Referenzlauf |
| [SkinTokens](https://github.com/VAST-AI-Research/SkinTokens) | Rigging/Skinning | vorhandenes Skelett, Gewichte und Import |
| [UniRig](https://github.com/VAST-AI-Research/UniRig) | Rigging-Baseline | Skelett- und Gewichtskorrekturen |

Hunyuan3D-2.1 wegen territorialer Lizenzbeschränkungen nicht als Standard für Deutschland/EU einplanen; Lizenztext vor jeder Nutzung erneut prüfen. Für alle Kandidaten Code, Gewichte, Abhängigkeiten und kommerzielle Nutzungsbedingungen getrennt prüfen. Keine Hardwarezahlen als eigene Messungen ausgeben.

## Benchmarkprotokoll

1. Identische Quellen, Ausschnitte, Auflösung und dokumentierte Parameter; Form und Ansicht getrennt erfassen.
2. Artefakt-Hashes, Modell-/Gewichtsversion, Hardware, Laufzeit, RAM/VRAM, Dateigröße und Fehler speichern.
3. Silhouette und Landmarken gegen Referenz vergleichen; verdeckte Bereiche als unsicher markieren. Bei verfügbarer 3D-Referenz Oberflächenabstand ergänzen.
4. Mesh-Komponenten, degenerierte Flächen, UVs, Material, Normalen und Detailtreue an Gesicht/Pfoten/Fell/Gelenken prüfen.
5. Kandidaten ausschließlich als Review-Entwürfe importieren. Übernahme nur ausdrücklich, revisionsgebunden und rückgängig machbar.

## Rigging und Morph

Bestehende 59-Bone-Hierarchie und stabile Joint-/Mesh-IDs als Vertragsgrundlage. Vorhergesagte Gewichte in gespeicherten Posen und Moves gegenprüfen; Finger, Zehen, Augenlider und Schweif gesondert bewerten. Fehlende/mehrdeutige Regionen bleiben im Studio editierbar.

Gleiches Skelett bedeutet keine Morph-Kompatibilität. Für direkte Morphs identische Vertexanzahl, Indexreihenfolge und kompatible Faces nachweisen oder eine geprüfte Remesh-/Transferabbildung erzeugen. Kernanatomie, Fell-/Hautschichten, mechanische Abdeckungen und formabhängige Zusatzteile trennen. Zwischenformen auf Selbstüberschneidung, degenerierte Flächen, Normalen und Silhouettenabweichung prüfen. Keine Freigabe vor visueller Referenzabnahme beider Endformen.

## Offen

Keine Kandidatenintegration, kein neuer Modelllauf und keine GPU-Abnahme durch dieses Dokument. Nächster Schritt: reproduzierbare Adaptervorprüfung und Referenzbenchmark auf tatsächlich verfügbarer Hardware.
