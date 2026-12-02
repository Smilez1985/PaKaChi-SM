import { createClusterFormReferenceCoverageReport } from './cluster-form-reference-coverage.ts';
import type { ClusterFormReferenceCoverageReport, ClusterFormReferenceCoverageRow } from './cluster-form-reference-coverage.ts';
import type { Cluster2DSemanticCatalog } from './cluster-2d-classifier.ts';
import type { ClusterManifest } from './cluster-architecture.ts';
import type { ImageReferenceDocument } from './image-reference.ts';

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
  const summary = node('p', 'Charakter ' + report.characterId + ' · Referenzavatar ' + report.avatarId + ' · Nur lesende Prüfung');
  host.append(summary);
  for (const [label, side] of [['Tierform', report.animal], ['Arbeitsform', report.humanoid]] as const) {
    const rows = [...side.parts, ...side.surfaceLayers];
    const count = (status: string) => rows.filter(row => row.status === status).length;
    host.append(node('p', label + ': ' + side.referenceLandmarks + ' bestätigte Landmarken · ' +
      side.referenceRegions + ' Referenzregionen · ' + side.assignedTriangles + '/' + side.totalTriangles +
      ' zugeordnete Dreiecke · Evidenz: ' + count('reference-and-mesh') + ' Referenz + Mesh, ' +
      count('reference-only') + ' nur Referenz, ' + count('mesh-only') + ' nur Mesh, ' +
      count('missing') + ' ohne Evidenz'));
  }
  const table = node('table');
  const header = node('tr');
  for (const title of ['Form', 'Semantik', 'Evidenz', 'Referenzregionen', 'Ansichten / Posen', 'Dreiecke', 'Mesh-IDs']) header.append(node('th', title));
  table.append(header);
  for (const [label, side] of [['Tierform', report.animal], ['Arbeitsform', report.humanoid]] as const) {
    const appendRows = (kind: string, rows: ClusterFormReferenceCoverageRow[]) => {
      for (const row of rows) {
        const tr = node('tr');
        tr.append(node('th', label + ' · ' + kind), node('td', row.label + ' · ' + row.id),
          node('td', row.status), node('td', row.referenceRegionIds.join(', ') || '—'),
          node('td', [...row.viewIds, ...row.poseIds].join(' / ') || '—'),
          node('td', String(row.triangleCount)), node('td', row.meshIds.join(', ') || '—'));
        table.append(tr);
      }
    };
    appendRows('Anatomie', side.parts);
    appendRows('Layer', side.surfaceLayers);
  }
  host.append(table);
  host.append(node('p', 'Wichtig: „Referenz + Mesh“ bedeutet nur gemeinsame semantische IDs. Es ist keine geprüfte Landmarken-zu-Dreieck-Korrespondenz und kein Geometrievergleich. Der Bericht erzeugt oder verändert keine Zuordnungen.'));
}
export function mountClusterFormReferenceCoverage(
  host: HTMLElement,
  getCatalog: () => Cluster2DSemanticCatalog | undefined,
): { dispose: () => void } {
  const panel = node('section'); panel.className = 'form-comparison';
  panel.append(node('h3', '2D-Referenzabdeckung je Form'));
  panel.append(node('p', 'Für beide Formen jeweils das Bildreferenz-Dokument und das passende Cluster-Manifest laden. Die Referenz-Avatar-ID und Form-ID werden explizit angegeben.'));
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
  const humanoidImage = makeFile('Arbeitsform · Bildreferenz JSON');
  const humanoidManifest = makeFile('Arbeitsform · Cluster-Manifest JSON');
  const avatar = makeText('Gemeinsame Referenz-Avatar-ID', 'z. B. pakachi');
  const animalForm = makeText('Tierform-ID im Referenzdokument', 'z. B. animal');
  const humanoidForm = makeText('Arbeitsform-ID im Referenzdokument', 'z. B. work');
  const button = node('button', 'Referenzabdeckung prüfen'); button.type = 'button'; button.disabled = true;
  const status = node('p', 'Vier Dateien und alle drei IDs angeben.'); status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  const output = node('div'); output.className = 'form-comparison-report';
  const controls = [animalImage.input, animalManifest.input, humanoidImage.input, humanoidManifest.input, avatar.input, animalForm.input, humanoidForm.input];
  const update = () => { button.disabled = !controls.every(input => input.type === 'file' ? !!input.files?.length : !!input.value.trim()); };
  controls.forEach(input => input.addEventListener('change', update));
  controls.slice(4).forEach(input => input.addEventListener('input', update));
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
      const report = createClusterFormReferenceCoverageReport({
        catalog,
        animal: { document: animalDoc, manifest: animalMesh, identity: { avatarId: avatar.input.value.trim(), formId: animalForm.input.value.trim() } },
        humanoid: { document: humanoidDoc, manifest: humanoidMesh, identity: { avatarId: avatar.input.value.trim(), formId: humanoidForm.input.value.trim() } },
      });
      render(output, report);
      status.textContent = 'Referenzabdeckung erfolgreich erstellt. Es wurden keine Daten verändert.';
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : String(error);
    } finally { update(); }
  });
  panel.append(animalImage.label, animalManifest.label, humanoidImage.label, humanoidManifest.label,
    avatar.label, animalForm.label, humanoidForm.label, button, status, output);
  host.replaceChildren(panel);
  return { dispose: () => { controls.forEach(input => { input.removeEventListener('change', update); input.removeEventListener('input', update); }); button.replaceWith(); host.replaceChildren(); } };
}
