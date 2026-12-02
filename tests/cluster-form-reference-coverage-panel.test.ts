import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { mountClusterFormReferenceCoverage } from '../src/cluster-form-reference-coverage-panel.ts';
import type { ClusterManifest } from '../src/cluster-architecture.ts';
import type { ImageReferenceDocument } from '../src/image-reference.ts';

function manifest(form: 'animal' | 'humanoid', meshId: string): ClusterManifest {
  return {
    schemaVersion: 1, form, sourceAssetSha256: (form === 'animal' ? 'a' : 'b').repeat(64),
    algorithmId: 'panel-test', algorithmVersion: '1.0.0', generatedAt: '2026-12-02T00:00:00.000Z',
    revision: 0,
    parts: [{ id: 'body', name: 'Body', parentPartId: null, orderKey: [1], rigBoneIds: [] }],
    layers: [{ id: 'fur', name: 'Fur', partId: null, orderKey: [1] }],
    meshes: [{ id: meshId, sourceMeshIndex: 0, sourceMeshName: 'Body', primitiveIndex: 0, vertexCount: 3, triangleCount: 1 }],
    assignments: [{ meshId, triangleIndex: 0, partId: 'body', surfaceLayerId: 'fur', origin: 'user', policy: 'locked', confidence: 1, reason: 'reviewed' }],
    overrides: [],
  };
}
function reference(formId: string, viewId: string, regionId: string, hash: string): ImageReferenceDocument {
  return {
    format: 'pakachi-image-reference', version: 1,
    source: { sha256: hash.repeat(64), width: 200, height: 100 },
    regions: [{ id: regionId, label: 'Body', kind: 'view', status: 'confirmed', geometry: { type: 'rectangle', x: 10, y: 10, width: 80, height: 80 } }],
    views: [{ id: viewId, label: 'Front', regionIds: [regionId] }],
    forms: [{ id: formId, label: formId, viewIds: [viewId] }],
    avatars: [{ id: 'pakachi-avatar', label: 'PaKaChi', formIds: [formId] }],
    landmarks: [{ id: 'center-' + formId, regionId, partId: 'body', surfaceLayerId: 'fur', poseId: 'neutral', x: 50, y: 50, radiusPx: 20 }],
  };
}
type FakeInput = { files?: unknown; value: string; dispatchEvent(event: any): boolean; click(): void; disabled: boolean };
function installFile(input: FakeInput, value: unknown): void {
  Object.defineProperty(input, 'files', { configurable: true, value: [{ size: JSON.stringify(value).length, text: async () => JSON.stringify(value) }] });
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

test('Studio reference coverage panel accepts both form references and displays evidence rows', async () => {
  const window = new Window();
  const previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const previousEvent = Object.getOwnPropertyDescriptor(globalThis, 'Event');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: window.document as unknown as Document });
  Object.defineProperty(globalThis, 'Event', { configurable: true, value: window.Event as unknown as typeof Event });
  try {
    const host = window.document.createElement('div');
    const panel = mountClusterFormReferenceCoverage(host as unknown as HTMLElement, () => ({
      schemaVersion: 1, characterId: 'pakachi',
      parts: [{ id: 'body', label: 'Body', parentPartId: null }],
      surfaceLayers: [{ id: 'fur', label: 'Fur', partId: null }],
    }));
    const files = host.querySelectorAll('input[type="file"]');
    installFile(files[0] as unknown as FakeInput, reference('animal-form', 'animal-front', 'animal-body', 'c'));
    installFile(files[1] as unknown as FakeInput, manifest('animal', 'animal-mesh'));
    installFile(files[2] as unknown as FakeInput, reference('work-form', 'work-front', 'work-body', 'd'));
    installFile(files[3] as unknown as FakeInput, manifest('humanoid', 'work-mesh'));
    const textInputs = host.querySelectorAll('input[type="text"]');
    for (const [index, value] of ['pakachi-avatar', 'animal-form', 'work-form'].entries()) {
      (textInputs[index] as unknown as FakeInput).value = value;
      (textInputs[index] as unknown as FakeInput).dispatchEvent(new window.Event('input', { bubbles: true }));
    }
    const button = host.querySelector('button') as unknown as FakeInput;
    assert.equal(button.disabled, false);
    button.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.match(host.textContent ?? '', /Referenzabdeckung erfolgreich/);
    assert.match(host.textContent ?? '', /reference-and-mesh/);
    assert.match(host.textContent ?? '', /animal-body/);
    assert.match(host.textContent ?? '', /work-mesh/);
    assert.match(host.textContent ?? '', /keine Daten verändert/);
    panel.dispose();
    assert.equal(host.childElementCount, 0);
  } finally {
    window.happyDOM.abort();
    if (previousDocument) Object.defineProperty(globalThis, 'document', previousDocument);
    else delete (globalThis as { document?: Document }).document;
    if (previousEvent) Object.defineProperty(globalThis, 'Event', previousEvent);
    else delete (globalThis as { Event?: typeof Event }).Event;
  }
});
