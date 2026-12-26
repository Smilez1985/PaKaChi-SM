import { createClusterFormReferenceCoverageReport } from './cluster-form-reference-coverage.ts';
import type { ClusterFormReferenceCoverageReport, ClusterFormReferenceCoverageRow } from './cluster-form-reference-coverage.ts';
import type { Cluster2DSemanticCatalog } from './cluster-2d-classifier.ts';
import type { ClusterManifest } from './cluster-architecture.ts';
import type { ImageReferenceDocument } from './image-reference.ts';
import type { StudioLandmarkEvidenceBundle } from './studio-landmark-evidence.ts';

const MAX_FILE_BYTES = 20 * 1024 * 1024;
function node<K extends keyof HTMLElementTagNameMap>(tag: K, value?: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (value !== undefined) element.textContent = value;
  return element;
}
async function readJson<T>(input: HTMLInputElement, label: string): Promise<T> {
  const file = input.files?.[0];
  if (!file) throw new Error(label + ': Datei fehlt.');
  if (file.size > MAX_FILE_BYTES) throw new Error(label + ': Datei überschreitet 20 MB.');
  try { return JSON.parse(await file.text()) as T; }
  catch { throw new Error(label + ': ungültiges JSON.'); }
}
function render(host: HTMLElement, report: ClusterFormReferenceCoverageReport): void {
  host.replaceChildren();
  host.append(node('p', 'Charakter ' + report.characterId + ' · Referenzavatar ' + report.avatarId + ' · Nur lesende Prüfung'));
  for (const [label, side] of [['Tierform', report.animal], ['Arbeitsform', report.humanoid]] as const) {
    const rows = [...side.parts, ...side.surfaceLayers];
    const count = (status: string) => rows.filter(row => row.status === status).length;
    const mapped = side.landmarkCorrespondence;
    host.append(node('p', label + ': ' + side.referenceLandmarks + ' bestätigte Landmarken · ' +
      side.referenceRegions + ' Referenzregionen · ' + side.assignedTriangles + '/' + side.totalTriangles +
      ' zugeordnete Dreiecke · ' + (mapped.sidecarProvided
        ? mapped.reviewedLandmarks + ' bestätigte 2D/3D-Korrespondenzen, ' + mapped.referenceLandmarksWithoutReview + ' ohne 3D-Zuordnung, ' + mapped.reviewedTriangles + ' betroffene Dreiecke'
        : 'kein Landmarken-Korrespondenz-Sidecar geladen') + ' · Evidenz: ' +
      count('reference-and-mesh') + ' Referenz + Mesh, ' + count('reference-only') +
      ' nur Referenz, ' + count('mesh-only') + ' nur Mesh, ' + count('missing') + ' ohne Evidenz'));
  }
  const table = node('table');
  const header = node('tr');
  for (const title of ['Form', 'Semantik', 'Evidenz', 'Referenzregionen', 'Ansichten / Posen', 'Dreiecke', 'Mesh-IDs', 'Bestätigte 2D/3D-Belege']) header.append(node('th', title));
  table.append(header);
  for (const [label, side] of [['Tierform', report.animal], ['Arbeitsform', report.humanoid]] as const) {
    const appendRows = (kind: string, rows: ClusterFormReferenceCoverageRow[]) => {
      for (const row of rows) {
        const tr = node('tr');
        tr.append(node('th', label + ' · ' + kind), node('td', row.label + ' · ' + row.id),
          node('td', row.status), node('td', row.referenceRegionIds.join(', ') || '—'),
          node('td', [...row.viewIds, ...row.poseIds].join(' / ') || '—'),
          node('td', String(row.triangleCount)), node('td', row.meshIds.join(', ') || '—'),
          node('td', row.reviewedLandmarkCount + ' Landmarken / ' + row.reviewedTriangleCount + ' Dreiecke'));
        table.append(tr);
      }
    };
    appendRows('Anatomie', side.parts);
    appendRows('Layer', side.surfaceLayers);
  }
  host.append(table);
  host.append(node('p', 'Wichtig: „Referenz + Mesh“ bedeutet nur gemeinsame semantische IDs. Der Sidecar-Abgleich prüft Quellhashes, Form-/Avatarbindung, Landmarkenmetadaten und Dreiecksgrenzen; er lädt die Live-Geometrie nicht erneut und beweist daher keine aktuelle geometrische Gleichheit. Der Bericht erzeugt oder verändert keine Zuordnungen.'));
}
export function mountClusterFormReferenceCoverage(
  host: HTMLElement,
  getCatalog: () => Cluster2DSemanticCatalog | undefined,
): { dispose: () => void } {
  const panel = node('section'); panel.className = 'form-comparison';
  panel.append(node('h3', '2D-Referenzabdeckung je Form'));
  panel.append(node('p', 'Für beide Formen jeweils Bildreferenz, Cluster-Manifest und optional den exportierten Landmarken-Korrespondenz-Sidecar laden. Avatar- und Form-IDs werden ausdrücklich angegeben.'));
  const makeFile = (labelText: string) => {
    const label = node('label', labelText);
    const input = node('input'); input.type = 'file'; input.accept = '.json,application/json';
    label.append(input); return { label, input };
  };
  const makeText = (labelText: string, placeholder: string) => {
    const label = node('label', labelText);
    const input = node('input'); input.type = 'text'; input.required = true; input.placeholder = placeholder;
    label.append(input); return { label, input };
  };
  const animalImage = makeFile('Tierform · Bildreferenz JSON');
  const animalManifest = makeFile('Tierform · Cluster-Manifest JSON');
  const animalEvidence = makeFile('Tierform · Landmarken-Korrespondenz JSON (optional)');
  const humanoidImage = makeFile('Arbeitsform · Bildreferenz JSON');
  const humanoidManifest = makeFile('Arbeitsform · Cluster-Manifest JSON');
  const humanoidEvidence = makeFile('Arbeitsform · Landmarken-Korrespondenz JSON (optional)');
  const avatar = makeText('Gemeinsame Referenz-Avatar-ID', 'z. B. pakachi');
  const animalForm = makeText('Tierform-ID im Referenzdokument', 'z. B. animal');
  const humanoidForm = makeText('Arbeitsform-ID im Referenzdokument', 'z. B. work');
  const button = node('button', 'Referenzabdeckung prüfen'); button.type = 'button'; button.disabled = true;
  const status = node('p', 'Vier Pflichtdateien, optional zwei Sidecars und alle drei IDs angeben.'); status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  const output = node('div'); output.className = 'form-comparison-report';
  const requiredFiles = [animalImage.input, animalManifest.input, humanoidImage.input, humanoidManifest.input];
  const optionalFiles = [animalEvidence.input, humanoidEvidence.input];
  const identityInputs = [avatar.input, animalForm.input, humanoidForm.input];
  const controls = [...requiredFiles, ...optionalFiles, ...identityInputs];
  const update = () => { button.disabled = !requiredFiles.every(input => !!input.files?.length) || !identityInputs.every(input => !!input.value.trim()); };
  controls.forEach(input => input.addEventListener('change', update));
  identityInputs.forEach(input => input.addEventListener('input', update));
  button.addEventListener('click', async () => {
    button.disabled = true; output.replaceChildren(); status.textContent = 'Referenzabdeckung wird geprüft …';
    try {
      const catalog = getCatalog();
      if (!catalog) throw new Error('Zuerst ein Studio-Projekt mit gemeinsamem Charakterkatalog öffnen.');
      const [animalDoc, animalMesh, humanoidDoc, humanoidMesh] = await Promise.all([
        readJson<ImageReferenceDocument>(animalImage.input, 'Tierform-Referenz'),
        readJson<ClusterManifest>(animalManifest.input, 'Tierform-Manifest'),
        readJson<ImageReferenceDocument>(humanoidImage.input, 'Arbeitsform-Referenz'),
        readJson<ClusterManifest>(humanoidManifest.input, 'Arbeitsform-Manifest'),
      ]);
      const [animalSidecar, humanoidSidecar] = await Promise.all([
        animalEvidence.input.files?.length ? readJson<StudioLandmarkEvidenceBundle>(animalEvidence.input, 'Tierform-Landmarken') : Promise.resolve(null),
        humanoidEvidence.input.files?.length ? readJson<StudioLandmarkEvidenceBundle>(humanoidEvidence.input, 'Arbeitsform-Landmarken') : Promise.resolve(null),
      ]);
      const report = createClusterFormReferenceCoverageReport({
        catalog,
        animal: { document: animalDoc, manifest: animalMesh, landmarkEvidence: animalSidecar, identity: { avatarId: avatar.input.value.trim(), formId: animalForm.input.value.trim() } },
        humanoid: { document: humanoidDoc, manifest: humanoidMesh, landmarkEvidence: humanoidSidecar, identity: { avatarId: avatar.input.value.trim(), formId: humanoidForm.input.value.trim() } },
      });
      render(output, report);
      status.textContent = 'Referenzabdeckung erfolgreich erstellt. Es wurden keine Daten verändert.';
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : String(error);
    } finally { update(); }
  });
  panel.append(animalImage.label, animalManifest.label, animalEvidence.label,
    humanoidImage.label, humanoidManifest.label, humanoidEvidence.label,
    avatar.label, animalForm.label, humanoidForm.label, button, status, output);
  host.replaceChildren(panel);
  return { dispose: () => { controls.forEach(input => { input.removeEventListener('change', update); input.removeEventListener('input', update); }); button.replaceWith(); host.replaceChildren(); } };
}
