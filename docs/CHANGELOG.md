## [Unreleased]

- 2026-12-29: Generator-Paarbenchmark um konservativen Topologie- und Bind-Matrixvergleich ergänzt; exakte Indexfolgen und endliche eingebettete FLOAT-MAT4-Bindmatrizen werden mit Fixture-Regressionen geprüft. Fehlende, ungültige oder nicht unterstützte Evidenz bleibt unbekannt; keine Morph-Freigabe. Topologievergleich durch CI #245 bestätigt.

- 2026-12-29: Generator-Paarbenchmark vergleicht zusätzlich die vollständigen Vorfahrenketten benannter Skin-Joints. Mehrfach-Eltern und ungültige Hierarchien bleiben ausdrücklich `unknown`; daraus wird keine Morph-Freigabe abgeleitet. Fixture-Regressionen für passende, abweichende und ungültige Hierarchien ergänzt.

- 2026-12-28: Offizielle Research-Vorauswahl für Bild-zu-3D und KI-Rigging ergänzt. TRELLIS.2, Step1X-3D und SkinTokens/TokenRig werden anhand Upstream-Angaben eingeordnet; Morph-Kompatibilität bleibt ein separates Freigabe-Gate. Keine Modellgewichte geladen und keine Benchmark- oder CI-Läufe gestartet (Dokumentationsänderung).
