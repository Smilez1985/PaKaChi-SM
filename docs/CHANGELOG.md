## [Unreleased]

### Added
- Die Studio-Referenzabdeckung akzeptiert jetzt optional pro Tier-/Arbeitsform den exportierten Landmarken-Korrespondenz-Sidecar. Der read-only Bericht prüft Quellbild-/Quellasset-Hashes, Avatar-/Formbindung, Referenz-Landmarkenmetadaten, Mesh-IDs und Dreiecksgrenzen und weist bestätigte Zuordnungen, nicht zugeordnete Referenz-Landmarken sowie betroffene Dreiecke getrennt aus. Die UI kennzeichnet Sidecars als optional und warnt, dass keine erneute Live-Geometrieprüfung erfolgt. Regressionen decken gültige Sidecars und veraltete/falsche Belege ab.
- Studio-Panel „2D-Referenzabdeckung je Form“ integriert: Tier- und Arbeitsform-Referenzdokumente sowie Cluster-Manifeste werden mit expliziter Avatar-/Form-ID geprüft. Die Oberfläche zeigt pro Anatomie-Part und Layer Referenzregionen, Ansichten, Posen, Mesh-IDs und den Evidenzstatus. Read-only, keine automatische 3D-Korrespondenz. Eine Happy-DOM-Regression prüft den vollständigen Upload- und Anzeigeablauf; der Cluster-Landmark-Workflow führt den Test explizit aus.
- Der gemeinsame Tier-/Arbeitsform-Anatomievergleich zeigt neben absoluten Dreieckszahlen jetzt je Form normierte Prozentanteile pro anatomischem Part und Oberflächen-Layer sowie die gesamte zugeordnete/unaufgelöste Topologie-Abdeckung. Die Anzeige warnt ausdrücklich, dass diese Anteile von der Triangulierungsdichte abhängen und keine Flächenanteile oder geometrische Gleichheit darstellen. Regressionen prüfen vollständige und teilweise unaufgelöste Manifeste.

### Security
- Dependency-Audit und Cluster-Landmark-CI [#46995807226](https://github.com/Smilez1985/PaKaChi-SM/actions/runs/46995807226) erfolgreich: Audit, Cluster-/Inventar-/Landmark-Regressionen, Browserregression für 3D-Surface-Picking und TypeScript vollständig grün.
