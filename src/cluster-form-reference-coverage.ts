import { validateClusterManifest } from './cluster-architecture.ts';
import type { ClusterManifest } from './cluster-architecture.ts';
import { imageReferenceLandmarksToCluster2DSeeds, validateCluster2DSemanticCatalog } from './cluster-2d-classifier.ts';
import type { Cluster2DSemanticCatalog } from './cluster-2d-classifier.ts';
import { compareClusterCharacterForms } from './cluster-form-comparison.ts';
import type { ImageReferenceDocument } from './image-reference.ts';
import { validateImageReferenceDocument } from './image-reference.ts';

export interface ClusterFormReferenceSide {
  document: ImageReferenceDocument;
  identity: { avatarId: string; formId: string };
  manifest: ClusterManifest;
}
export interface ClusterFormReferenceCoverageInput {
  catalog: Cluster2DSemanticCatalog;
  animal: ClusterFormReferenceSide;
  humanoid: ClusterFormReferenceSide;
}
export type ClusterReferenceEvidenceStatus = 'reference-and-mesh' | 'reference-only' | 'mesh-only' | 'missing';
export interface ClusterFormReferenceCoverageRow {
  id: string;
  label: string;
  referenceLandmarkCount: number;
  referenceRegionIds: string[];
  viewIds: string[];
  poseIds: string[];
  triangleCount: number;
  meshIds: string[];
  status: ClusterReferenceEvidenceStatus;
}
export interface ClusterFormReferenceCoverageSide {
  form: 'animal' | 'humanoid';
  avatarId: string;
  formId: string;
  sourceImageSha256: string;
  sourceAssetSha256: string;
  totalTriangles: number;
  assignedTriangles: number;
  unassignedTriangles: number;
  referenceLandmarks: number;
  referenceRegions: number;
  parts: ClusterFormReferenceCoverageRow[];
  surfaceLayers: ClusterFormReferenceCoverageRow[];
}
export interface ClusterFormReferenceCoverageReport {
  characterId: string;
  avatarId: string;
  animal: ClusterFormReferenceCoverageSide;
  humanoid: ClusterFormReferenceCoverageSide;
  policy: 'read-only';
  automaticCorrespondenceCreated: false;
  geometryCompared: false;
}

type Evidence = { count: number; regions: Set<string>; views: Set<string>; poses: Set<string> };
type Topology = { count: number; meshes: Set<string> };

function buildSide(
  side: ClusterFormReferenceSide,
  form: 'animal' | 'humanoid',
  catalog: Cluster2DSemanticCatalog,
): ClusterFormReferenceCoverageSide {
  const documentIssues = validateImageReferenceDocument(side.document);
  if (documentIssues.length) throw new Error('Invalid ' + form + ' image reference: ' + documentIssues.map(issue => issue.path).join(', '));
  const manifestIssues = validateClusterManifest(side.manifest);
  if (manifestIssues.length) throw new Error('Invalid ' + form + ' cluster manifest: ' + manifestIssues.map(issue => issue.code).join(', '));
  if (side.manifest.form !== form) throw new Error('Expected a ' + form + ' form manifest.');
  if (!side.identity?.avatarId || !side.identity?.formId) throw new Error('An explicit ' + form + ' reference avatar and form identity are required.');
  const avatar = side.document.avatars.find(item => item.id === side.identity.avatarId);
  const referenceForm = side.document.forms.find(item => item.id === side.identity.formId);
  if (!avatar?.formIds.includes(side.identity.formId) || !referenceForm) {
    throw new Error('The selected ' + form + ' avatar/form identity is not linked in the image reference.');
  }

  const allowedViews = new Set(referenceForm.viewIds);
  const viewByRegion = new Map<string, string>();
  for (const view of side.document.views) if (allowedViews.has(view.id)) {
    for (const regionId of view.regionIds) viewByRegion.set(regionId, view.id);
  }
  const seeds = imageReferenceLandmarksToCluster2DSeeds(side.document, catalog)
    .filter(seed => seed.avatarId === side.identity.avatarId && seed.formId === side.identity.formId);
  const landmarks = new Map((side.document.landmarks ?? []).map(item => [item.id, item]));
  const partEvidence = new Map<string, Evidence>();
  const layerEvidence = new Map<string, Evidence>();
  const addEvidence = (target: Map<string, Evidence>, id: string, regionId: string, viewId: string, poseId: string) => {
    const current = target.get(id) ?? { count: 0, regions: new Set<string>(), views: new Set<string>(), poses: new Set<string>() };
    current.count++;
    current.regions.add(regionId);
    current.views.add(viewId);
    current.poses.add(poseId);
    target.set(id, current);
  };
  for (const seed of seeds) {
    const landmark = landmarks.get(seed.id);
    const viewId = landmark && viewByRegion.get(landmark.regionId);
    if (!landmark || !viewId) continue;
    addEvidence(partEvidence, seed.partId, landmark.regionId, viewId, seed.poseId);
    if (seed.surfaceLayerId) addEvidence(layerEvidence, seed.surfaceLayerId, landmark.regionId, viewId, seed.poseId);
  }

  const partTopology = new Map<string, Topology>();
  const layerTopology = new Map<string, Topology>();
  for (const assignment of side.manifest.assignments) {
    const addTopology = (target: Map<string, Topology>, id: string) => {
      const current = target.get(id) ?? { count: 0, meshes: new Set<string>() };
      current.count++;
      current.meshes.add(assignment.meshId);
      target.set(id, current);
    };
    if (assignment.partId) addTopology(partTopology, assignment.partId);
    if (assignment.surfaceLayerId) addTopology(layerTopology, assignment.surfaceLayerId);
  }
  const rows = (entries: Array<{id:string;label:string}>, refs: Map<string,Evidence>, topology: Map<string,Topology>) =>
    entries.map(entry => {
      const evidence = refs.get(entry.id);
      const mesh = topology.get(entry.id);
      const referenceLandmarkCount = evidence?.count ?? 0;
      const triangleCount = mesh?.count ?? 0;
      const status: ClusterReferenceEvidenceStatus = referenceLandmarkCount && triangleCount
        ? 'reference-and-mesh' : referenceLandmarkCount ? 'reference-only' : triangleCount ? 'mesh-only' : 'missing';
      return {
        id: entry.id, label: entry.label, referenceLandmarkCount,
        referenceRegionIds: [...(evidence?.regions ?? [])].sort(),
        viewIds: [...(evidence?.views ?? [])].sort(),
        poseIds: [...(evidence?.poses ?? [])].sort(),
        triangleCount, meshIds: [...(mesh?.meshes ?? [])].sort(), status,
      };
    });
  const referenceRegionIds = new Set(seeds.map(seed => landmarks.get(seed.id)?.regionId).filter((id): id is string => !!id));
  const unassignedTriangles = side.manifest.assignments.filter(item => item.partId === null).length;
  return {
    form, avatarId: side.identity.avatarId, formId: side.identity.formId,
    sourceImageSha256: side.document.source.sha256, sourceAssetSha256: side.manifest.sourceAssetSha256,
    totalTriangles: side.manifest.assignments.length,
    assignedTriangles: side.manifest.assignments.length - unassignedTriangles,
    unassignedTriangles, referenceLandmarks: seeds.length, referenceRegions: referenceRegionIds.size,
    parts: rows(catalog.parts, partEvidence, partTopology),
    surfaceLayers: rows(catalog.surfaceLayers, layerEvidence, layerTopology),
  };
}

/**
 * Joins confirmed 2D landmark evidence with semantic 3D topology coverage.
 * It never pairs individual image landmarks with mesh triangles and never
 * interprets 2D pixels as 3D geometry.
 */
export function createClusterFormReferenceCoverageReport(
  input: ClusterFormReferenceCoverageInput,
): ClusterFormReferenceCoverageReport {
  if (!input?.catalog || !input.animal || !input.humanoid) throw new Error('A shared catalog and both form reference sides are required.');
  const catalogIssues = validateCluster2DSemanticCatalog(input.catalog);
  if (catalogIssues.length) throw new Error('Invalid shared character catalog: ' + catalogIssues.join(', '));
  if (input.animal.identity.avatarId !== input.humanoid.identity.avatarId) {
    throw new Error('Both forms must belong to the same explicitly selected reference avatar.');
  }
  // Validate both manifests atomically, including their shared semantic IDs and form slots.
  compareClusterCharacterForms(input.catalog, input.animal.manifest, input.humanoid.manifest);
  const animal = buildSide(input.animal, 'animal', input.catalog);
  const humanoid = buildSide(input.humanoid, 'humanoid', input.catalog);
  return {
    characterId: input.catalog.characterId, avatarId: animal.avatarId, animal, humanoid,
    policy: 'read-only', automaticCorrespondenceCreated: false, geometryCompared: false,
  };
}
