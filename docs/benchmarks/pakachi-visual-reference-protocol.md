# PaKaChi – Bildgebundenes Referenzprotokoll

Status: Entwurf, noch keine vermessene Referenz oder visuelle Abnahme.

## Quelle und Formen

Die vom Projekteigentümer gelieferte offizielle Vorlage zeigt links die Tierform (animal) und rechts die Arbeitsform (humanoid). Die Quelle ist das Bild selbst, nicht eine textbasierte Charakterbeschreibung. Die im Chat angegebene Bildgröße beträgt 1536 × 1024 px; vor einer Messung müssen die tatsächlich verwendete Datei, ihre Abmessungen und ihr SHA-256 erneut geprüft und protokolliert werden. Solange die Originaldatei nicht im Benchmark verfügbar und gehasht ist, darf keine Messung als reproduzierbar bezeichnet werden.

## Messablauf

1. Originaldatei unverändert archivieren und SHA-256 berechnen.
2. Beide Figuren anhand expliziter Crop-Rechtecke isolieren; Koordinaten und Crop-Version speichern.
3. Je Figur sichtbare Silhouette manuell oder reproduzierbar segmentieren; Maske und Methode speichern.
4. Sichtbare Landmarken markieren; verdeckte Punkte bleiben null. Keine Rückseitengeometrie aus der Frontansicht ableiten.
5. Kandidaten aus dokumentierter Kamera und Pose rendern; nicht stillschweigend skalieren, spiegeln oder umformen.
6. Ausrichtung getrennt von Bewertung dokumentieren: erlaubte Translation/Skalierung für Bildvergleich, keine freie Verformung.
7. Silhouette mit IoU und Landmarkenfehler in normalisierten Crop-Koordinaten messen; nicht sichtbare Merkmale bleiben unbewertet.
8. Ergebnisse für animal und humanoid getrennt berichten. Menschliche Prüfung für Gesicht, Fell, Materialien und Identität bleibt erforderlich.

## Referenzmanifest (Vorlage, keine Messdaten)

```json
{
  "schema": "pakachi-visual-reference-v1",
  "source": {"path": null, "sha256": null, "width": null, "height": null},
  "forms": {
    "animal": {"crop": null, "view": null, "mask": null, "landmarks": {}},
    "humanoid": {"crop": null, "view": null, "mask": null, "landmarks": {}}
  }
}
```

Crop: `[x,y,width,height]` in Originalpixeln. Landmarke: `[x,y]` im normierten Crop (0–1) oder null. Koordinatenursprung oben links. Masken und Kandidatenrenderings erhalten eigene SHA-256-Hashes.

## Empfohlene Landmarken

Gemeinsame IDs, sofern sichtbar: nose, eye_left, eye_right, ear_tip_left, ear_tip_right, chest_core, tail_tip, tail_root, shoulder_left, shoulder_right, foot_front_left, foot_front_right. Bei der Arbeitsform zusätzlich elbow_left/right, wrist_left/right, knee_left/right, ankle_left/right und fingertip_left/right, soweit eindeutig sichtbar. Anatomische Seiten müssen im Datensatz erklärt werden; keine stillschweigende Spiegelung.

## Grenzen

Die vorhandene Einzelansicht belegt weder Rückseite noch verdeckte Anatomie, Topologie, Fellaufbau oder Morph-Korrespondenz. Fehlende Ansichten und Landmarken sind `not measured`, nicht null Prozent Fehler. Das Protokoll ist noch nicht gegen die Originaldatei ausgeführt; es ersetzt keine automatische Segmentierung, kein Rigging und keine visuelle Freigabe.
