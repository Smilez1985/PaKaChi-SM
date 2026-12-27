import type { ImageReferenceDocument } from './image-reference.ts';
import type { ClusterFormCalibrationPairReport } from './cluster-form-calibration-pair.ts';
import type { StudioFormModelPair } from './studio-form-model-pair.ts';

export interface StudioFormCalibrationSelection {
  avatarId: string;
  formId: string;
  poseId: string;
  targetForm: 'animal' | 'humanoid';
}

export type StudioFormPairCalibrationEvaluate = (
  animal: StudioFormCalibrationSelection,
  humanoid: StudioFormCalibrationSelection,
) => Promise<ClusterFormCalibrationPairReport>;

function selectionFields(
  parent: HTMLElement,
  documentRef: ImageReferenceDocument,
  pair: StudioFormModelPair,
  form: 'animal' | 'humanoid',
): { pose: HTMLSelectElement; getSelection: () => StudioFormCalibrationSelection; updateCoverage: () => void } {
  const asset = pair[form];
  const reference = asset.generationReference;
  const identity = reference.selection;
  const label = form === 'animal' ? 'Tierform' : 'Arbeitsform';
  const heading = document.createElement('h4');
  heading.textContent = label;
  parent.append(heading);

  if (identity.avatar.id !== pair.avatarId || identity.form.id !== asset.formId) {
    throw new Error(label + ': gespeicherte Modellslot-ID und Originalreferenz-Identität stimmen nicht überein.');
  }

  const region = documentRef.regions.find(item => item.id === identity.regionId);
  const view = documentRef.views.find(item => item.id === identity.view.id);
  const refForm = documentRef.forms.find(item => item.id === identity.form.id);
  const avatar = documentRef.avatars.find(item => item.id === identity.avatar.id);
  if (!region || region.status !== 'confirmed' || !view?.regionIds.includes(region.id) ||
      !refForm?.viewIds.includes(view.id) || !avatar?.formIds.includes(refForm.id) ||
      reference.source.sha256.toLowerCase() !== documentRef.source.sha256.toLowerCase()) {
    throw new Error(label + ': gespeicherte Generierungsreferenz passt nicht zur geladenen Bildreferenz.');
  }

  const allowedViews = new Set(refForm.viewIds);
  const viewByRegion = new Map<string, string>();
  for (const viewId of refForm.viewIds) {
    const formView = documentRef.views.find(item => item.id === viewId);
    if (!formView) throw new Error(label + ': die Bildreferenz enthält eine fehlende Ansicht.');
    for (const regionId of formView.regionIds) viewByRegion.set(regionId, formView.id);
  }
  const confirmedRegions = new Set(documentRef.regions
    .filter(item => item.status === 'confirmed')
    .map(item => item.id));
  const calibrations = (documentRef.cameraCalibrations ?? []).filter(camera =>
    camera.avatarId === identity.avatar.id &&
    camera.formId === identity.form.id &&
    allowedViews.has(camera.viewId) &&
    camera.sourceImageSha256.toLowerCase() === documentRef.source.sha256.toLowerCase());

  const poseIds = new Set<string>();
  for (const camera of calibrations) poseIds.add(camera.poseId);
  for (const landmark of documentRef.landmarks ?? []) {
    if (landmark.poseId && confirmedRegions.has(landmark.regionId) && viewByRegion.has(landmark.regionId)) {
      poseIds.add(landmark.poseId);
    }
  }

  const description = document.createElement('p');
  description.className = 'subtle';
  description.textContent = avatar.label + ' / ' + refForm.label +
    ' · Startreferenz: ' + view.label + ' / ' + region.label;
  parent.append(description);

  const poseLabel = document.createElement('label');
  poseLabel.textContent = 'Zu prüfende Pose';
  const pose = document.createElement('select');
  pose.append(new Option('Bitte auswählen …', ''));
  for (const poseId of [...poseIds].sort()) pose.append(new Option(poseId, poseId));
  poseLabel.append(pose);
  parent.append(poseLabel);

  const coverage = document.createElement('p');
  coverage.className = 'subtle';
  coverage.setAttribute('aria-live', 'polite');
  parent.append(coverage);

  const updateCoverage = () => {
    const selectedPose = pose.value;
    if (!selectedPose) {
      coverage.textContent = 'Noch keine Pose ausgewählt.';
      return;
    }
    const landmarkViews = new Set((documentRef.landmarks ?? [])
      .filter(landmark => landmark.poseId === selectedPose &&
        confirmedRegions.has(landmark.regionId) && viewByRegion.has(landmark.regionId))
      .map(landmark => viewByRegion.get(landmark.regionId)!));
    const calibratedViews = new Set(calibrations
      .filter(camera => camera.poseId === selectedPose)
      .map(camera => camera.viewId));
    const calibratedCount = [...landmarkViews].filter(viewId => calibratedViews.has(viewId)).length;
    const missingViews = [...landmarkViews]
      .filter(viewId => !calibratedViews.has(viewId))
      .sort();
    const coveragePercent = landmarkViews.size === 0
      ? 'nicht bewertbar'
      : Math.round(calibratedCount / landmarkViews.size * 100) + ' %';
    coverage.textContent = 'Kalibrierte Landmarken-Ansichten: ' + calibratedCount + ' / ' +
      landmarkViews.size + ' (' + coveragePercent + ') · fehlende Kalibrierung: ' +
      (missingViews.join(', ') || 'keine') +
      ' · ausgewertet werden alle bestätigten Ansichten dieser Form.';
  };

  pose.addEventListener('change', updateCoverage);
  if (pose.options.length === 2) pose.selectedIndex = 1;
  updateCoverage();

  return {
    pose,
    updateCoverage,
    getSelection: () => ({
      avatarId: identity.avatar.id,
      formId: identity.form.id,
      poseId: pose.value,
      targetForm: form,
    }),
  };
}

function statusLabel(status: ClusterFormCalibrationPairReport['animal']['items'][number]['status']): string {
  if (status === 'ready') return 'Bereit';
  if (status === 'rejected') return 'Abgelehnt';
  return 'Beobachtungen fehlen';
}

function reasonLabel(reason: string | null): string {
  switch (reason) {
    case 'At least two calibrated views are required for depth.':
      return 'Mindestens zwei kalibrierte Ansichten sind für die Tiefenbestimmung erforderlich.';
    case 'Camera observations do not share one explicit coordinate frame.':
      return 'Die Kamerabeobachtungen verwenden keinen gemeinsamen expliziten Koordinatenrahmen.';
    case 'Camera rays do not provide a stable triangulation.':
      return 'Die Kamerastrahlen ergeben keine stabile Triangulation.';
    case 'Triangulated landmark lies behind at least one camera.':
      return 'Die triangulierte Landmarke liegt hinter mindestens einer Kamera.';
    case 'Camera baseline is too small for reliable depth.':
      return 'Die Kameraparallaxe ist für eine zuverlässige Tiefenbestimmung zu klein.';
    case 'Multi-view ray residual exceeds the configured tolerance.':
      return 'Der Mehransichts-Strahlfehler überschreitet die eingestellte Toleranz.';
    case 'No calibrated observations are available for this landmark.':
      return 'Für diese Landmarke liegen keine kalibrierten Beobachtungen vor.';
    default:
      return reason ?? 'Kein zusätzlicher Hinweis.';
  }
}

function renderSide(
  parent: HTMLElement,
  label: string,
  report: ClusterFormCalibrationPairReport['animal'],
): void {
  const section = document.createElement('section');
  const heading = document.createElement('h4');
  heading.textContent = label + ' · bereit: ' + report.readyCount +
    ' · abgelehnt: ' + report.rejectedCount +
    ' · Beobachtungen fehlen: ' + report.missingObservationCount;
  section.append(heading);

  const thresholds = document.createElement('p');
  thresholds.className = 'subtle';
  thresholds.textContent = 'Grenzwerte: Parallaxe mindestens ' +
    report.thresholds.minParallaxDegrees.toFixed(2) + '° · Strahlfehler höchstens ' +
    report.thresholds.maxRayErrorWorld.toFixed(4) + ' Welteinheiten.';
  section.append(thresholds);

  const tableWrap = document.createElement('div');
  tableWrap.style.overflowX = 'auto';
  const table = document.createElement('table');
  table.setAttribute('aria-label', label + ' Landmarken-Kalibrierungsqualität');
  const head = document.createElement('thead');
  const headerRow = document.createElement('tr');
  for (const title of ['Landmarke', 'Anatomie-Part', 'Status', 'Ansichten', 'Parallaxe', 'Strahlfehler', 'Konfidenz', 'Prüfhinweis']) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = title;
    headerRow.append(cell);
  }
  head.append(headerRow);
  table.append(head);

  const body = document.createElement('tbody');
  if (report.items.length === 0) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 8;
    cell.textContent = 'Keine bestätigten Landmarken für diese Pose vorhanden.';
    row.append(cell);
    body.append(row);
  }
  for (const item of report.items) {
    const row = document.createElement('tr');
    row.dataset.status = item.status;
    const views = 'kalibriert: ' + (item.calibratedViewIds.join(', ') || 'keine') +
      ' · vorhanden: ' + (item.viewIds.join(', ') || 'keine');
    const values = [
      item.landmarkId,
      item.partId,
      statusLabel(item.status),
      views,
      item.parallaxDegrees === null ? '—' : item.parallaxDegrees.toFixed(2) + '°',
      item.rayErrorWorld === null ? '—' : item.rayErrorWorld.toFixed(4),
      item.confidence === null ? '—' : (item.confidence * 100).toFixed(1) + ' %',
      reasonLabel(item.reason),
    ];
    for (const value of values) {
      const cell = document.createElement('td');
      cell.textContent = value;
      row.append(cell);
    }
    body.append(row);
  }
  table.append(body);
  tableWrap.append(table);
  section.append(tableWrap);
  parent.append(section);
}

export function mountStudioFormCalibrationPairPanel(
  container: HTMLElement,
  documentRef: ImageReferenceDocument,
  pair: StudioFormModelPair,
  onEvaluate: StudioFormPairCalibrationEvaluate,
): void {
  container.replaceChildren();
  const heading = document.createElement('h3');
  heading.textContent = 'PaKaChi: Kalibrierungsqualität beider Originalformen';
  container.append(heading);

  const help = document.createElement('p');
  help.className = 'subtle';
  help.textContent = 'Prüft bestätigte Landmarken über alle Ansichten der gespeicherten Tier- und Arbeitsform-Referenzen. Eine ausreichende Mehransichtsabdeckung allein genügt nicht: Parallaxe und Strahlfehler müssen ebenfalls innerhalb der Grenzwerte liegen.';
  container.append(help);

  const columns = document.createElement('div');
  columns.style.display = 'grid';
  columns.style.gridTemplateColumns = 'repeat(auto-fit,minmax(220px,1fr))';
  columns.style.gap = '16px';
  const animalBox = document.createElement('section');
  const humanoidBox = document.createElement('section');
  columns.append(animalBox, humanoidBox);
  container.append(columns);

  let animal: ReturnType<typeof selectionFields>;
  let humanoid: ReturnType<typeof selectionFields>;
  try {
    animal = selectionFields(animalBox, documentRef, pair, 'animal');
    humanoid = selectionFields(humanoidBox, documentRef, pair, 'humanoid');
  } catch (error) {
    const warning = document.createElement('p');
    warning.setAttribute('role', 'status');
    warning.textContent = error instanceof Error ? error.message : String(error);
    container.append(warning);
    return;
  }

  const status = document.createElement('p');
  status.className = 'subtle';
  status.setAttribute('role', 'status');
  status.textContent = 'Beide Referenzzuordnungen sind aus den gespeicherten Form-Assets übernommen.';
  container.append(status);

  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Kalibrierungsqualität beider Formen prüfen';
  button.disabled = !animal.pose.value || !humanoid.pose.value;
  container.append(button);

  const results = document.createElement('div');
  results.setAttribute('aria-live', 'polite');
  container.append(results);

  const syncSelection = () => {
    results.replaceChildren();
    button.disabled = !animal.pose.value || !humanoid.pose.value;
    status.textContent = 'Poseauswahl geändert. Der vorherige Bericht wurde verworfen.';
  };
  animal.pose.addEventListener('change', () => {
    animal.updateCoverage();
    syncSelection();
  });
  humanoid.pose.addEventListener('change', () => {
    humanoid.updateCoverage();
    syncSelection();
  });

  button.addEventListener('click', () => { void (async () => {
    if (button.disabled) return;
    button.disabled = true;
    results.replaceChildren();
    status.textContent = 'Landmarken, Kamerarahmen, Parallaxe und Strahlfehler beider Formen werden geprüft …';
    try {
      const report = await onEvaluate(animal.getSelection(), humanoid.getSelection());
      if (!container.isConnected) return;
      status.textContent = 'Beide Formen ausgewertet · gemeinsamer Referenzavatar: ' + report.avatarId;
      const summary = document.createElement('p');
      summary.textContent = 'Landmarken gesamt: ' + report.totals.landmarks +
        ' · bereit: ' + report.totals.ready +
        ' · abgelehnt: ' + report.totals.rejected +
        ' · Beobachtungen fehlen: ' + report.totals.missingObservations;
      results.append(summary);
      renderSide(results, 'Tierform', report.animal);
      renderSide(results, 'Arbeitsform', report.humanoid);
      const note = document.createElement('p');
      note.className = 'subtle';
      note.textContent = 'Nur Diagnose: Es werden keine Kameras automatisch kalibriert, keine 3D-Punkte exportiert und keine Modell-/Referenzdaten verändert. Erst nach bestandener Kalibrierungsprüfung ist der Silhouettenvergleich sinnvoll.';
      results.append(note);
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : String(error);
    } finally {
      button.disabled = !animal.pose.value || !humanoid.pose.value;
    }
  })(); });
}
