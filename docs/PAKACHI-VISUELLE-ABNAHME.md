# Visuelle Abnahme des Original-PaKaChi

## Zweck und Freigabeprinzip

Diese Abnahme bewertet die tatsächlichen Tier- und Arbeitsform-3D-Modelle gegen die freigegebenen Originalreferenzen. Sie ist eine Produktprüfung, kein Generator-, Rigging- oder CI-Test.

**Es gibt keine Gesamtfreigabe durch einen einzelnen IoU-Wert.** Silhouette, Anatomie, Gesicht, Oberflächen und mechanische Details werden getrennt beurteilt. Ein nicht geprüfter Bereich bleibt offen und darf nicht als bestanden gelten.

## Verbindlicher Referenzbestand

- Gemeinsamer Charakter-/Stilanker: [Pakachi-Referenz.png](references/Pakachi-Referenz.png)
- Korrigierter humanoider Endform-Stilanker: [Pakachi-Endform-Stilanker.png](references/Pakachi-Endform-Stilanker.png)
- Tierform-Ansichten: [pakachi-animal-views.png](references/pakachi-3d/pakachi-animal-views.png)
- Arbeitsform-Ansichten: [pakachi-humanoid-views.png](references/pakachi-3d/pakachi-humanoid-views.png)
- Arbeitsform-Orbit: [pakachi-humanoid-orbit.gif](references/pakachi-3d/pakachi-humanoid-orbit.gif)

Die 72 Bilder unter `public/legacy/pakachi/frames/` sind die originale Transformationssequenz. Sie sind kein Ersatz für kalibrierte Mehransichten und dürfen nicht als 72 unabhängige 3D-Kameraansichten interpretiert werden.

## Vorprüfung der vorhandenen Entwurfsansichten · 2026-12-19

Die vier Ansichten unter `references/pakachi-3d/` zeigen ausdrücklich die **unriggten Entwurfsmodelle** aus `public/model-zoo/pakachi-drafts/`, nicht die später erzeugten Rig-GLBs. Die Generierungsdokumentation benennt bereits folgende sichtbare Abweichungen; der direkte Vergleich mit den Stilankern bestätigt sie:

- **Gesicht/Augen:** Augen- und Gesichtsproportionen weichen vom großen, ausdrucksstarken grünen PaKaChi-Gesicht ab.
- **Fell/Farbwirkung:** Das Entwurfsrendering wirkt grau-braun und deutlich weniger kontrastreich; das charakteristische dunkle Fell mit klaren, leuchtend grünen Flächen kommt nicht ausreichend heraus.
- **Mechanische Details:** Die klaren dunklen Gelenkgehäuse mit grünen Leuchtringen aus dem Stilanker sind in den Entwurfsansichten nicht entsprechend ausgeprägt.
- **Pfoten/Hände:** Finger-/Zehenabgrenzung und Pfotenform sind in den Entwurfsansichten noch nicht überzeugend.

**Wichtige Abgrenzung:** Diese Feststellungen betreffen ausschließlich die dokumentierten Draft-Ansichten. Sie sind keine Sichtprüfung der daraus erzeugten Rig-GLBs. Für die Rig-GLBs existiert inzwischen ein separater, hashgebundener Rendernachweis (siehe nächster Abschnitt); die Draft-Befunde dürfen nicht auf die Rig-Modelle übertragen werden.

## Erste Sichtprüfung der geriggten Modelle · 2026-12-19

Der Workflow [PaKaChi rigged visual evidence #50521517444](https://github.com/Smilez1985/PaKaChi-SM/actions/runs/50521517444) hat beide Original-PaKaChi-Rig-GLBs erzeugt und die tatsächlichen GLBs in Chromium gerendert. Die Rigging-E2E-Prüfungen waren 2/2 erfolgreich. Das heruntergeladene Artefakt `pakachi-rigged-visual-evidence` (4,15 MB) enthält zwölf PNG-Ansichten (je Form Charakter, Pose, Finger/Hände bzw. Pfoten sowie Front, Seite und Rückseite), den Playwright-Report und `visual-evidence/pakachi-rig-assets.json` mit Commit-ID, Dateigröße und SHA-256 beider GLBs.

Die erste Sichtung bestätigt, dass die beiden generierten Rig-Modelle visuell darstellbar sind und die grün-schwarze PaKaChi-Farbgebung tragen. Sie bestätigt **keine** vollständige Referenztreue: Gesicht, Proportionen, Pfoten/Hände, Gelenkgehäuse, Fellverteilung und Materialübergänge müssen weiterhin systematisch gegen die jeweiligen Originalansichten geprüft werden. Deshalb bleibt die gesamte Abnahmematrix unten offen; es wird kein pass vergeben.

**Konkrete Auffälligkeiten in den ersten Charakter-Renderings (Vorbefund, noch nicht als vollständiger Kriterienstatus gewertet):**

- **Tierform:** Die Pfoten-/Zehenkappen sind erkennbar, aber die dunklen Gelenkgehäuse und mechanischen Übergänge treten gegenüber dem Fellkörper kaum hervor. An den Fellkonturen und einzelnen grünen Flächen sind unruhige bzw. fleckige Übergänge sichtbar.
- **Arbeitsform:** Die grünen und hellen Flächen wirken stellenweise wolkig/fleckig statt als kontrollierte, saubere technische Akzente. Die Hände sind in der Frontalansicht nicht gleich gut lesbar; die sichtbare Hand rechts im Bild wirkt sehr schmal und mechanisch-skelettartig. Die Gelenksegmente sind zwar getrennt, aber die gewünschte klare Konstruktion aus dunklem Gehäuse und definiertem grünem Leuchtring ist noch nicht deutlich genug.
- **Beide Formen:** Das Fell wirkt an Silhouetten und Übergängen teilweise körnig/ausgefranst. Diese Bereiche müssen in vergrößerten Detailansichten geprüft und gegen die Referenz korrigiert werden, bevor ein Kriterium freigegeben werden kann.

Der erste Artefaktlauf enthielt das Manifest noch nicht, weil Playwright sein `test-results`-Verzeichnis vor dem Rendern leert. Commit [22f0879](https://github.com/Smilez1985/PaKaChi-SM/commit/22f08795d992835b75c3732aaaac3569b47e765e) verlegte es nach `visual-evidence/`. Der erfolgreiche zweite Lauf #50521517444 bestätigt den gemeinsamen Upload; die Dateiliste und die beiden Asset-Hashes wurden direkt aus dem ZIP geprüft.


**Einschränkung der aktuellen Renderings:** Die Screenshots zeigen Rig-/Studio-Hilfen (Gelenklinien, Marker und/oder Transform-Gizmo). Sie eignen sich zum Nachweis der geriggten Form und der Pose-Deformation, aber nicht als saubere Produktbilder für eine belastbare Bewertung von Oberflächen, Silhouette und Detailtreue. Daher bleiben alle acht Kriterien der Matrix für beide Formen weiterhin offen. Die Roadmap führt die sauberen Produktansichten als nächsten separaten Schritt.

## Prüfumfang je Form

Jede Zeile wird separat für Tierform und Arbeitsform ausgefüllt. Statuswerte:

- `not-reviewed`: noch nicht geprüft
- `pass`: sichtbar und anhand der passenden Referenz geprüft
- `needs-correction`: konkrete Abweichung festgestellt
- `blocked`: Prüfung wegen fehlender Referenz, Ansicht oder Modellqualität nicht möglich

| Kriterium | Tierform | Arbeitsform | Prüfhinweis |
|---|---|---|---|
| Gesamtsilhouette und Proportionen | offen | offen | Front, Seite und Rückansicht; keine verdeckten oder abgeschnittenen Bereiche |
| Kopf und Gesichtsidentität | offen | offen | Augen, Schnauze/Mundbereich, Ohren und charakteristische Panda-Chimera-Merkmale |
| Pfoten und Hände | offen | offen | Form, Anzahl, Übergänge und klare Abgrenzung der Gliedmaßen |
| Anatomie und Gelenkführung | offen | offen | plausible Segmentlängen, Gelenkpositionen und Bewegungsfreiheit |
| Fell und Oberflächenqualität | offen | offen | Fellverteilung, saubere Konturen, keine störenden Spitzen oder Artefakte |
| Mechanische Details | offen | offen | dunkle Gelenke, technische Verbindungen und saubere Abdeckungen passend zur Form |
| Materialien und Farbgestaltung | offen | offen | schwarzes/grünes technisches Erscheinungsbild; keine unbeabsichtigten Materialwechsel |
| Übergänge und Mesh-Qualität | offen | offen | sichtbare Nähte, Löcher, Durchdringungen, Flächenfehler und überlappende Teile |

## Mess- und Bildnachweise

Für jeden geprüften Punkt festhalten:

1. Formslot, Referenzdatei, Ansicht und Pose.
2. Exakte Modellversion bzw. Asset-SHA-256.
3. Status und kurze Begründung.
4. Bei `needs-correction`: betroffene Körperregion, beobachtete Abweichung und gewünschte Korrektur.
5. Bei `blocked`: fehlende Voraussetzung, die eine belastbare Prüfung verhindert.

Silhouetten-IoU, Precision und Recall sind nur unterstützende Messwerte für die äußere Kontur in genau der geprüften Ansicht. Sie belegen weder Materialtreue noch Gesichtsähnlichkeit, korrekte Anatomie, Fellqualität oder Rigging-Tauglichkeit. Pixelvergleiche sind nur gültig, wenn Quellbildregion, Bildhash, Pose, Kamerakalibrierung und Modell-Koordinatenrahmen eindeutig zusammenpassen.

## Freigabekriterien

- Beide Formslots müssen separat geprüft werden.
- Alle acht Kriterien müssen je Form den Status `pass` haben.
- Kein `not-reviewed`, `needs-correction` oder `blocked` darf bei einer Produktfreigabe offen bleiben.
- Jede Korrektur muss am tatsächlichen GLB/Studio-Modell sichtbar sein und anschließend erneut gegen dieselbe Referenz geprüft werden.
- Die Freigabe muss die geprüften Asset-Hashes nennen. Nach einer Geometrieänderung ist die betroffene Prüfung ungültig und zu wiederholen.

**Aktueller Stand:** Diese Datei definiert das Abnahmeverfahren. Sie enthält bewusst keine fingierten Prüfergebnisse. Die Originalmodelle sind erst nach tatsächlicher visueller Prüfung freizugeben.
