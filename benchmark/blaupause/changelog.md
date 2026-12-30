# Benchmark-Changelog

Alle relevanten Änderungen am eigenständigen PaKaChi-Benchmark werden hier versioniert dokumentiert. Offene Arbeiten stehen ausschließlich in der [Roadmap](roadmap.md); dieses Dokument verwendet keinen Abschnitt `Unreleased`.

Das Format folgt [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Benchmark-Versionen sind unabhängig von PaKaChi-SM-Produktversionen.

## [0.2.0] - 2026-12-30 08:55 +01:00

### Added
- Experimentellen Primitive-Extras-Vertrag für namespaced, eindeutige Vertex-IDs im Paarbenchmark dokumentiert; IDs folgen der POSITION-Reihenfolge.
- ID-Bijection unabhängig von Koordinaten und remapped Indexvergleich ergänzt; fehlende oder ungültige Evidenz bleibt unknown, abweichende ID-Mengen im gemeinsamen Namespace false.
- Regressionstests für umsortierte IDs, remapped Topologie, abweichende ID-Mengen, fremde Namespaces und doppelte IDs ergänzt.

### Changed
- Morph-Freigabe bleibt false; Produzentenprovenienz, reale Artefakte und Zwischenformen sind nicht durch Fixture-Erfolg belegt.
- Code-CI Verify #52632548502 für Commit 010f762: success.

## [0.1.0] - 2026-12-28

### Added
- Eigenständige Benchmark-Blaupause unter `benchmark/blaupause/` mit Design, inkrementeller Roadmap und Changelog angelegt.
- Verbindliche Regeln für Branch-/CI-Disziplin, kleine überprüfbare Meilensteine und Überführung abgeschlossener Roadmap-Punkte in den Changelog festgelegt.
- Local-first-Benchmarkarchitektur mit idempotenter Installation, Manifest-/Besitznachweis und fail-closed Uninstaller spezifiziert.
- CLI-Auswahl, Hardwareinventar, Hyper-V-/GPU-Passthrough-Prüfung, Ergebnisformat und Qualitätsgates für Generator- und Riggingadapter festgelegt.
- Offene Implementierungsarbeiten in einzeln abarbeitbare Meilensteine zerlegt.
