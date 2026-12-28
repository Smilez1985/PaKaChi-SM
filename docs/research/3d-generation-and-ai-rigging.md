# Research: 3D-Generierung, KI-Rigging und Morph-Korrespondenz

**Stand:** 2026-12-28  
**Zweck:** Auswahl reproduzierbarer, lokal betreibbarer Adapter für PaKaChi-SM. Diese Recherche ist eine Vorauswahl anhand offizieller Projektquellen, kein eigener Modelllauf und keine Qualitätsabnahme.

## 1. PaKaChi-Anforderungen

Die Originalbilder der Tierform und Arbeitsform sind die maßgebliche Geometrie- und Stilreferenz. Textbeschreibungen dürfen sie nicht ersetzen. Jeder Kandidat wird getrennt nach Geometrie, Material, Rigging und Formwechsel bewertet.

Mindestanforderungen:

- Referenzbilder und Modellrevisionen unverändert mit SHA-256 dokumentieren.
- Wenn das Modell mehrere Ansichten unterstützt, dieselben offiziellen Ansichten in derselben Reihenfolge verwenden. Fehlende Ansichten ausdrücklich markieren.
- Vorder-, Rück-, Seiten- und Detailansichten gegen die Originale vergleichen; keine generischen Internetbilder als Ersatzreferenz.
- Generatorausgabe bleibt ein isolierter Kandidat. Sie darf Original-GLBs oder den Model Zoo nicht automatisch überschreiben.
- GLB-Importfähigkeit ist nur ein technischer Check. Sie belegt weder Referenztreue noch Rigging- oder Morph-Qualität.
- Gleich viele Bones bedeuten keine gemeinsame Oberflächentopologie. Ein Morph-Nachweis benötigt gleiche Vertexzahl, Indexreihenfolge und kompatible Faces oder eine explizit geprüfte Korrespondenz-/Transferabbildung.

## 2. Vorauswahl Bild-zu-3D

| Kandidat | Belegter Stand aus offizieller Quelle | PaKaChi-Einschätzung |
| --- | --- | --- |
| TripoSR | Bestehender CPU-fähiger lokaler Fallback; in PaKaChi bereits angebunden. Upstream lädt Modell und erzeugt Mesh aus Einzelbild. | Beibehalten als Verfügbarkeits-/Fallbackpfad. Bekannte Schwächen bei Rückseiten und feinen Details müssen gemessen werden. |
| TRELLIS.2 | 4B-Modell, Bild-zu-3D, beliebige Topologien und PBR-Attribute; offizielles Repo nennt Linux als getestete Plattform und mindestens 24 GB NVIDIA-GPU-Speicher. Code/Modell MIT; einzelne Abhängigkeiten haben eigene Lizenzen. | Höchste Priorität für einen späteren Qualitätskandidaten, aber nicht als Standardinstaller: Hardwarehürde, Linux-/CUDA-Bindung und Subdependency-Prüfung. |
| TRELLIS (Original) | Offizielles Repo nennt mindestens 16 GB NVIDIA-GPU-Speicher und Linux als getestete Plattform. | Vergleichsbaseline, falls TRELLIS.2 auf der Zielhardware nicht läuft. |
| Step1X-3D | Offizielles Repository beschreibt hochauflösende Textur-/Geometrieerzeugung und führt Apache-2.0 als Projektlizenz. | Zweite Qualitätskandidatur. Hardwarebedarf, Checkpoint-Verfügbarkeit, vollständige Abhängigkeit-/Gewichtslizenzen und reproduzierbarer PaKaChi-Import sind vor einem Lauf separat zu verifizieren. |
| InstantMesh | Einzelbild-/Multi-View-Rekonstruktion ist als Forschungsrichtung relevant. | Nicht priorisieren, bevor aktueller offizieller Code-, Gewicht-, Lizenz- und Hardwarestand geprüft und ein reproduzierbarer Adapterpfad nachgewiesen ist. |
| Hunyuan3D-Familie | Mehrteilige Shape-/Texture-Pipelines sind grundsätzlich relevant. | Keine Freigabe auf Basis älterer Sekundärangaben. Modellversion, regionale Nutzungsbedingungen, Gewichte und alle Abhängigkeiten vor jeder Evaluierung neu anhand der konkreten offiziellen Lizenz prüfen. |

### Vorauswahl und Reihenfolge

1. TripoSR bleibt der vorhandene Fallback und dient als reproduzierbare Referenzpipeline.
2. TRELLIS.2 wird als erster High-End-Kandidat geprüft, sobald eine geeignete Linux/NVIDIA-Umgebung mit mindestens 24 GB VRAM verfügbar ist.
3. Step1X-3D wird als zweiter Kandidat auf Installierbarkeit, Hardware und Lizenzvollständigkeit geprüft.
4. TRELLIS (Original) dient nur als Vergleich, wenn es einen konkreten Hardware-/Qualitätsgrund gibt.
5. Weitere Modelle kommen erst nach Quellen- und Lizenzprüfung in den Benchmark.

Die Angaben sind Upstream-Mindest-/Testbedingungen, keine Zusage, dass PaKaChi auf jeder entsprechend ausgestatteten Maschine lauffähig ist.

## 3. KI-Auto-Rigging

### SkinTokens / TokenRig

Das offizielle VAST-AI-Research-Projekt beschreibt SkinTokens als gelernte kompakte Repräsentation für Skinning-Gewichte und TokenRig als autoregressives Modell, das Skelett-Hierarchie und Vertex-Gewichte gemeinsam aus einem 3D-Mesh erzeugt. Das Projekt bezeichnet SkinTokens als Nachfolger von UniRig. Die README nennt mindestens 14 GB NVIDIA-GPU-Speicher für Inferenz und MIT als Projektlizenz.

**Priorität:** erster Rigging-Adapterkandidat. Vor Integration prüfen: exakte Checkpoint-Revision und -Lizenz, vollständige Abhängigkeiten, Blender-/GLB-Import, Joint-Namensstabilität, zusätzliche Gliedmaßen und Übertragbarkeit auf PaKaChi-Cluster. Ausgabe bleibt Review-Kandidat und wird nicht automatisch übernommen.

### UniRig und RigNet

UniRig bleibt als Vergleich zur getrennten Skelett-/Skinning-Vorhersage relevant; RigNet nur als ältere Baseline. Die aktuelle SkinTokens/TokenRig-Implementierung ist zuerst zu testen. Eine gemeinsame 59-Bone-Struktur darf nicht erzwungen werden, wenn das Modell eine andere Anatomie erkennt: stattdessen muss ein expliziter Mapping-Schritt stabile PaKaChi-Joint-IDs und semantische Regionen zuordnen.

## 4. Morph-Kompatibilität: eigenständiger Gate

Die Tier- und Arbeitsform besitzen eine gemeinsame 59-Gelenk-Hierarchie. Das allein erlaubt keinen vertexbasierten Morph. Vor jeder Morph-Freigabe müssen folgende Bedingungen getrennt geprüft werden:

1. stabile semantische Regions-/Cluster-IDs für Kopf, Rumpf, Gliedmaßen, Schweif, Fell/Haut und mechanische Anbauteile;
2. Korrespondenz zwischen Regionen und Oberflächenpunkten beider Formen;
3. gleiche Vertexzahl, Indexreihenfolge und kompatible Faces, oder eine versionierte und quantitativ geprüfte Transferabbildung;
4. getrennte Behandlung nicht korrespondierender Bauteile (kontrolliertes Ein-/Ausblenden statt künstlicher Hautbrücken);
5. Prüfung von Zwischenformen auf NaN, degenerierte Faces, Normalen-/Flächenorientierung, Selbstüberschneidung, Volumen- und Silhouettenabweichung;
6. menschliche Abnahme der beiden Endformen gegen die Originalreferenzen.

Bis diese Gates erfüllt sind, bleibt ein animierter 3D-Formwechsel gesperrt. Eine Demo mit zwei unabhängig geriggten Modellen ist kein Morph-Nachweis.

## 5. Benchmark-Protokoll

Für jeden Lauf ein unveränderliches Manifest erstellen:

- Eingabe-Referenzdateien, SHA-256, Abmessungen und Ansicht/Zuordnung;
- Repository, Commit/Tag, Modell-/Checkpoint-Revision, Lizenz-URL und Prüfdatum;
- Betriebssystem, Python, CUDA, Treiber, GPU, VRAM, RAM;
- Installations-/Inferenzbefehle, Parameter, Seed und Umgebungsvariablen;
- Laufzeit getrennt nach Setup, Modellladen, Generierung und Export;
- Output-SHA-256, Bytegröße, Mesh-/Primitive-/Vertex-/Face-/Material-/Textur-Zählung;
- Rigging: Joint-Hierarchie, Skin-Gewichte, Einflussverteilungen und Deformationstests;
- Ansichten und quantitative Werte für Silhouette/Landmarken, soweit reproduzierbar;
- Fehler, fehlende Ansichten und nicht gemessene Felder explizit ausweisen.

### Bewertungsdimensionen

| Dimension | Prüffrage |
| --- | --- |
| Referenztreue | Stimmen Silhouette, Proportionen, Gesicht, Pfoten/Hände, Schweif und Details mit der offiziellen Vorlage überein? |
| Rückseite/Mehransicht | Sind nicht sichtbare Bereiche plausibel und konsistent statt frei erfunden? |
| Geometrie | Sind Teile getrennt, Meshes geschlossen wo erforderlich, und Flächen/Normalen brauchbar? |
| Material | Sind Fell-/Haut-/Armor-Layer sauber getrennt; sind PBR-Maps korrekt und nicht fleckig? |
| Rigging | Sitzen Gelenke anatomisch; sind Gewichte lokal kohärent; funktionieren gespeicherte Posen und Moves? |
| Morph | Ist echte Vertex-/Face-Korrespondenz nachgewiesen und sind Zwischenformen stabil? |
| Betrieb | Reproduzierbar, lokal, Ressourcenbedarf, Laufzeit, Installationskomplexität und Lizenzlage? |

Fehlende Werte werden als `not measured` ausgewiesen, niemals als Null. Ein gewichteter Gesamtscore wird erst definiert, wenn die Messungen und Gewichte begründet sind. Keine automatische Übernahme allein aufgrund eines Scores.

## 6. Aktueller PaKaChi-Werkzeugstand

`scripts/benchmark-generator-glb.mjs` erstellt einen read-only GLB-Struktur-Fingerprint mit SHA-256, Bytegröße, Mesh-/Primitive-/Accessor-Zählungen, Skins/Joints, Materialien, Texturen, Bildern und Animationen. Das Werkzeug gibt ausdrücklich `visualReferenceScore: null` und `morphCompatibility: "not measured"` aus. Es ist eine technische Inventarisierung, kein visueller oder anatomischer Benchmark.

Die vorhandene Baseline `docs/benchmarks/pakachi-generator-baseline-2026-12-27.md` beruht auf historischen Rigging-Messdaten. Sie ist kein neuer Generatorlauf und keine menschliche Referenzabnahme.

## 7. Offizielle Quellen

- TRELLIS.2 Repository/README: https://github.com/microsoft/TRELLIS.2
- TRELLIS.2 Lizenz: https://github.com/microsoft/TRELLIS.2/blob/main/LICENSE
- TRELLIS (Original): https://github.com/microsoft/TRELLIS
- Step1X-3D Repository: https://github.com/stepfun-ai/Step1X-3D
- SkinTokens / TokenRig Repository: https://github.com/VAST-AI-Research/SkinTokens
- SkinTokens / TokenRig Modellhinweise: https://huggingface.co/VAST-AI/SkinTokens

**Prüfgrenze:** Diese Recherche basiert auf den oben verlinkten offiziellen Projektinformationen zum Stand des Dokuments. Modellgewichte, Drittanbieterabhängigkeiten und spätere Lizenzänderungen müssen vor Download, Installation oder kommerziellem Einsatz erneut geprüft werden.
