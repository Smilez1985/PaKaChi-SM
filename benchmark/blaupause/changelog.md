# Benchmark-Changelog

Alle relevanten Änderungen am eigenständigen PaKaChi-Benchmark werden hier versioniert dokumentiert. Offene Arbeiten stehen ausschließlich in der [Roadmap](roadmap.md); dieses Dokument verwendet keinen Abschnitt `Unreleased`.

Das Format folgt [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Benchmark-Versionen sind unabhängig von PaKaChi-SM-Produktversionen.

## [0.1.0] - 2026-12-28

### Added
- Eigenständige Benchmark-Blaupause unter `benchmark/blaupause/` mit Design, inkrementeller Roadmap und Changelog angelegt.
- Verbindliche Regeln für Branch-/CI-Disziplin, kleine überprüfbare Meilensteine und Überführung abgeschlossener Roadmap-Punkte in den Changelog festgelegt.
- Local-first-Benchmarkarchitektur mit idempotenter Installation, Manifest-/Besitznachweis und fail-closed Uninstaller spezifiziert.
- CLI-Auswahl, Hardwareinventar, Hyper-V-/GPU-Passthrough-Prüfung, Ergebnisformat und Qualitätsgates für Generator- und Riggingadapter festgelegt.
- Offene Implementierungsarbeiten in einzeln abarbeitbare Meilensteine zerlegt.
