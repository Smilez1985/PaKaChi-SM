import type { ImageReferenceDocument } from './image-reference.ts';
import type { ClusterFormSilhouetteSelection } from './cluster-form-silhouette-session.ts';
import type { ClusterFormSilhouettePairReport } from './cluster-form-silhouette-pair.ts';
import type { StudioFormModelPair } from './studio-form-model-pair.ts';

export type StudioFormPairSilhouetteCompare = (
  animal: ClusterFormSilhouetteSelection,
  humanoid: ClusterFormSilhouetteSelection,
) => Promise<ClusterFormSilhouettePairReport>;

function selectionFields(
  parent: HTMLElement,
  documentRef: ImageReferenceDocument,
  pair: StudioFormModelPair,
  form: 'animal' | 'humanoid',
): { pose: HTMLSelectElement; frame: HTMLInputElement; getSelection: () => ClusterFormSilhouetteSelection } {
  const asset = pair[form];
  const reference = asset.generationReference;
  const heading = document.createElement('h4');
  heading.textContent = form === 'animal' ? 'Tierform' : 'Arbeitsform';
  parent.append(heading);
  const identity = reference.selection;
  if (identity.avatar.id !== pair.avatarId || identity.form.id !== asset.formId) {
    throw new Error((form === 'animal' ? 'Tierform' : 'Arbeitsform') +
      ': gespeicherte Modellslot-ID und Originalreferenz-Identität stimmen nicht überein.');
  }
  const region = documentRef.regions.find(item => item.id === identity.regionId);
  const view = documentRef.views.find(item => item.id === identity.view.id);
  const refForm = documentRef.forms.find(item => item.id === identity.form.id);
  const avatar = documentRef.avatars.find(item => item.id === identity.avatar.id);
  if (!region || region.status !== 'confirmed' || !view?.regionIds.includes(region.id) ||
      !refForm?.viewIds.includes(view.id) || !avatar?.formIds.includes(refForm.id) ||
      reference.source.sha256.toLowerCase() !== documentRef.source.sha256.toLowerCase()) {
    throw new Error((form === 'animal' ? 'Tierform' : 'Arbeitsform') + ': gespeicherte Generierungsreferenz passt nicht zur geladenen Bildreferenz.');
  }
  const description = document.createElement('p');
  description.className = 'subtle';
  description.textContent = avatar.label + ' / ' + refForm.label + ' / ' + view.label + ' / ' + region.label;
  parent.append(description);
  const poseLabel = document.createElement('label');
  poseLabel.textContent = 'Kamerakalibrierte Pose';
  const pose = document.createElement('select');
  pose.append(new Option('Bitte auswählen …', ''));
  const calibrations = (documentRef.cameraCalibrations ?? []).filter(camera =>
    camera.avatarId === identity.avatar.id && camera.formId === identity.form.id &&
    camera.viewId === identity.view.id && camera.sourceImageSha256.toLowerCase() === documentRef.source.sha256.toLowerCase());
  for (const id of [...new Set(calibrations.map(camera => camera.poseId))]) pose.add(new Option(id, id));
  poseLabel.append(pose);
  parent.append(poseLabel);
  const frameLabel = document.createElement('label');
  frameLabel.textContent = 'Modell-Koordinatenrahmen-ID';
  const frame = document.createElement('input');
  frame.placeholder = 'Exakt wie in der Kamerakalibrierung';
  frameLabel.append(frame);
  parent.append(frameLabel);
  const syncFrame = () => {
    const matches = calibrations.filter(camera => camera.poseId === pose.value);
    if (matches.length === 1) frame.value = matches[0]!.coordinateFrameId ?? '';
    else frame.value = '';
  };
  pose.addEventListener('change', syncFrame);
  if (pose.options.length === 2) { pose.selectedIndex = 1; syncFrame(); }
  return {
    pose, frame,
    getSelection: () => ({
      avatarId: identity.avatar.id,
      formId: identity.form.id,
      viewId: identity.view.id,
      regionId: identity.regionId,
      poseId: pose.value,
      targetForm: form,
      meshCoordinateFrameId: frame.value.trim(),
    }),
  };
}

function visual(title: string, width: number, height: number): { wrap: HTMLElement; canvas: HTMLCanvasElement } {
  const wrap = document.createElement('div');
  wrap.className = 'cluster-silhouette-result';
  wrap.style.minWidth = '0';
  const heading = document.createElement('strong');
  heading.textContent = title;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.style.width = '100%';
  canvas.style.height = 'auto';
  canvas.style.imageRendering = 'pixelated';
  canvas.setAttribute('aria-label', title);
  wrap.append(heading, canvas);
  return { wrap, canvas };
}

function paintPairSide(section: HTMLElement, label: string, documentRef: ImageReferenceDocument, report: ClusterFormSilhouettePairReport['animal']): void {
  const grid = document.createElement('div');
  grid.className = 'cluster-silhouette-grid';
  grid.style.display = 'grid';
  grid.style.gridTemplateColumns = 'repeat(auto-fit,minmax(180px,1fr))';
  grid.style.gap = '12px';
  const source = visual(label + ' · bestätigte 2D-Region', report.imageWidth, report.imageHeight);
  const model = visual(label + ' · projizierte 3D-Silhouette', report.imageWidth, report.imageHeight);
  const deviation = visual(label + ' · Abweichungskarte', report.imageWidth, report.imageHeight);
  const overlay = visual(label + ' · 2D/3D-Überlagerung', report.imageWidth, report.imageHeight);
  const overlayContext = overlay.canvas.getContext('2d');
  const paintOverlay = () => {
    if (!overlayContext) return;
    overlayContext.clearRect(0, 0, report.imageWidth, report.imageHeight);
    overlayContext.drawImage(source.canvas, 0, 0);
    const pixels = overlayContext.createImageData(report.imageWidth, report.imageHeight);
    for (let i = 0; i < report.modelMask.length; i++) {
      if (report.modelMask[i] !== 1) continue;
      const offset = i * 4;
      pixels.data[offset] = 255;
      pixels.data[offset + 1] = 170;
      pixels.data[offset + 2] = 35;
      pixels.data[offset + 3] = 132;
    }
    overlayContext.putImageData(pixels, 0, 0);
  };
  const sourceContext = source.canvas.getContext('2d');
  if (sourceContext) {
    sourceContext.fillStyle = '#12181e';
    sourceContext.fillRect(0, 0, report.imageWidth, report.imageHeight);
    const asset = documentRef.source.asset;
    if (asset) {
      const image = new Image();
      image.onload = () => {
        if (!source.canvas.isConnected) return;
        sourceContext.drawImage(image, 0, 0, report.imageWidth, report.imageHeight);
        const maskCanvas = document.createElement('canvas');
        maskCanvas.width = report.imageWidth;
        maskCanvas.height = report.imageHeight;
        const maskContext = maskCanvas.getContext('2d');
        if (!maskContext) return;
        const mask = maskContext.createImageData(report.imageWidth, report.imageHeight);
        for (let i = 0; i < report.regionMask.length; i++) mask.data[i * 4 + 3] = report.regionMask[i] ? 255 : 0;
        maskContext.putImageData(mask, 0, 0);
        sourceContext.globalCompositeOperation = 'destination-in';
        sourceContext.drawImage(maskCanvas, 0, 0);
        sourceContext.globalCompositeOperation = 'source-over';
        paintOverlay();
      };
      image.src = 'data:' + asset.mediaType + ';base64,' + asset.data;
    } else {
      const pixels = sourceContext.createImageData(report.imageWidth, report.imageHeight);
      for (let i = 0; i < report.regionMask.length; i++) {
        const offset = i * 4;
        if (report.regionMask[i]) { pixels.data[offset] = 80; pixels.data[offset + 1] = 190; pixels.data[offset + 2] = 140; }
        pixels.data[offset + 3] = 255;
      }
      sourceContext.putImageData(pixels, 0, 0);
      paintOverlay();
    }
  }
  const modelContext = model.canvas.getContext('2d');
  if (modelContext) {
    const pixels = modelContext.createImageData(report.imageWidth, report.imageHeight);
    for (let i = 0; i < report.modelMask.length; i++) {
      const offset = i * 4, inside = report.modelMask[i] === 1;
      pixels.data[offset] = inside ? 50 : 18;
      pixels.data[offset + 1] = inside ? 205 : 24;
      pixels.data[offset + 2] = inside ? 160 : 30;
      pixels.data[offset + 3] = 255;
    }
    modelContext.putImageData(pixels, 0, 0);
    paintOverlay();
  }
  const deviationContext = deviation.canvas.getContext('2d');
  if (deviationContext) {
    const pixels = deviationContext.createImageData(report.imageWidth, report.imageHeight);
    for (let i = 0; i < report.regionMask.length; i++) {
      const region = report.regionMask[i] === 1, projected = report.modelMask[i] === 1, offset = i * 4;
      const color = region && projected ? [35, 210, 145] : projected ? [245, 90, 75] : region ? [65, 145, 245] : [18, 24, 30];
      pixels.data[offset] = color[0]!;
      pixels.data[offset + 1] = color[1]!;
      pixels.data[offset + 2] = color[2]!;
      pixels.data[offset + 3] = 255;
    }
    deviationContext.putImageData(pixels, 0, 0);
  }
  grid.append(source.wrap, model.wrap, overlay.wrap, deviation.wrap);
  section.append(grid);
}

export function mountStudioFormSilhouettePairPanel(
  container: HTMLElement,
  documentRef: ImageReferenceDocument,
  pair: StudioFormModelPair,
  onCompare: StudioFormPairSilhouetteCompare,
): void {
  container.replaceChildren();
  const heading = document.createElement('h3');
  heading.textContent = 'PaKaChi: beide Originalformen gemeinsam vergleichen';
  container.append(heading);
  const help = document.createElement('p');
  help.className = 'subtle';
  help.textContent = 'Tierform und Arbeitsform werden in einem atomaren, rein lesenden Lauf gegen ihre jeweils gespeicherte Original-Bildregion geprüft. Beide Kalibrierungen müssen exakt passen; fehlt eine Seite, gibt es keinen Gesamtbericht.';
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
  button.textContent = 'Tierform + Arbeitsform gemeinsam vergleichen';
  container.append(button);
  const results = document.createElement('div');
  results.setAttribute('aria-live', 'polite');
  container.append(results);
  button.addEventListener('click', () => { void (async () => {
    if (button.disabled) return;
    button.disabled = true;
    results.replaceChildren();
    status.textContent = 'Beide GLB-Modelle, Mesh-Identitäten und Kamerakalibrierungen werden geprüft …';
    try {
      const report = await onCompare(animal.getSelection(), humanoid.getSelection());
      if (!container.isConnected) return;
      status.textContent = 'Beide Formen erfolgreich verglichen · gemeinsamer Avatar: ' + report.avatarId;
      const summary = document.createElement('p');
      summary.textContent = 'Mittlere IoU: ' + (report.meanIntersectionOverUnion * 100).toFixed(2) +
        ' % · schwächste Form: ' + (report.minimumIntersectionOverUnion * 100).toFixed(2) +
        ' % · mittlere Präzision: ' + (report.meanPrecision * 100).toFixed(2) +
        ' % · mittlere Trefferquote: ' + (report.meanRecall * 100).toFixed(2) + ' %';
      results.append(summary);
      for (const [label, side] of [['Tierform', report.animal], ['Arbeitsform', report.humanoid]] as const) {
        const section = document.createElement('section');
        const title = document.createElement('h4');
        title.textContent = label;
        section.append(title);
        const metrics = document.createElement('p');
        metrics.textContent = 'IoU ' + (side.intersectionOverUnion * 100).toFixed(2) +
          ' % · Präzision ' + (side.precision * 100).toFixed(2) +
          ' % · Trefferquote ' + (side.recall * 100).toFixed(2) +
          ' % · Referenzpixel ' + side.regionPixelCount +
          ' · Modellpixel ' + side.modelPixelCount +
          ' · Überdeckung ' + side.intersectionPixelCount +
          ' · Modellüberhang ' + side.falsePositivePixelCount +
          ' · fehlende Abdeckung ' + side.falseNegativePixelCount;
        section.append(metrics);
        paintPairSide(section, label, documentRef, side);
        results.append(section);
      }
      const note = document.createElement('p');
      note.className = 'subtle';
      note.textContent = 'Die Auswertung misst ausschließlich projizierte Silhouetten. Fell, Farben, Materialien, Gesicht, Pfoten, Gelenke und anatomische Korrektheit sind damit nicht abgenommen. Keine Modell- oder Referenzdaten wurden verändert.';
      results.append(note);
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : String(error);
    } finally {
      button.disabled = false;
    }
  })(); });
}
