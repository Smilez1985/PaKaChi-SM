import { validateClusterManifest } from './cluster-architecture.ts';
import type { ClusterManifest } from './cluster-architecture.ts';
import { imageReferenceLandmarksToCluster2DSeeds, validateCluster2DSemanticCatalog } from './cluster-2d-classifier.ts';
import type { Cluster2DSemanticCatalog } from './cluster-2d-classifier.ts';
import { compareClusterCharacterForms } from './cluster-form-comparison.ts';
import type { ImageReferenceDocument } from './image-reference.ts';
import { validateImageReferenceDocument } from './image-reference.ts';
import type { StudioLandmarkEvidenceBundle } from './studio-landmark-evidence.ts';

export interface ClusterFormReferenceSide {
  document: ImageReferenceDocument;
  identity: { avatarId: string; formId: string };
  manifest: ClusterManifest;
  landmarkEvidence?: StudioLandmarkEvidenceBundle | null;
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
  reviewedLandmarkCount: number;
  reviewedTriangleCount: number;
  status: ClusterReferenceEvidenceStatus;
}
export interface ClusterFormLandmarkCorrespondenceCoverage {
  sidecarProvided: boolean;
  reviewedLandmarks: number;
  referenceLandmarksWithoutReview: number;
  reviewedTriangles: number;
  landmarkIds: string[];
  reviewedByPart: Record<string, { landmarks: number; triangles: number }>;
  reviewedBySurfaceLayer: Record<string, { landmarks: number; triangles: number }>;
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
  landmarkCorrespondence: ClusterFormLandmarkCorrespondenceCoverage;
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

function validateCorrespondenceSidecar(
  side: ClusterFormReferenceSide,
  form: 'animal' | 'humanoid',
  seeds: ReturnType<typeof imageReferenceLandmarksToCluster2DSeeds>,
): ClusterFormLandmarkCorrespondenceCoverage {
  const bundle = side.landmarkEvidence;
  if (bundle == null) return {
    sidecarProvided: false, reviewedLandmarks: 0,
    referenceLandmarksWithoutReview: seeds.length, reviewedTriangles: 0, landmarkIds: [],
    reviewedByPart: {}, reviewedBySurfaceLayer: {},
  };
  if (bundle.format !== 'pakachi-cluster-landmark-evidence' || bundle.version !== 1 ||
      bundle.formMappingConfirmed !== true || bundle.form !== form ||
      bundle.avatarId !== side.identity.avatarId || bundle.formId !== side.identity.formId ||
      bundle.sourceImageSha256 !== side.document.source.sha256 ||
      bundle.sourceAssetSha256 !== side.manifest.sourceAssetSha256 ||
      !Array.isArray(bundle.correspondences) || bundle.correspondences.length > 10000) {
    throw new Error('Invalid ' + form + ' landmark evidence sidecar provenance.');
  }
  const seedById = new Map(seeds.map(seed => [seed.id, seed]));
  const meshById = new Map(side.manifest.meshes.map(mesh => [mesh.id, mesh]));
  const seen = new Set<string>();
  const triangles = new Set<string>();
  const reviewedByPart = new Map<string, { landmarks: number; triangles: Set<string> }>();
  const reviewedBySurfaceLayer = new Map<string, { landmarks: number; triangles: Set<string> }>();
  for (const item of bundle.correspondences) {
    if (!item || typeof item !== 'object' || typeof item.landmarkId !== 'string' ||
        seen.has(item.landmarkId) || item.origin !== 'user' || item.policy !== 'locked') {
      throw new Error('Invalid or duplicate reviewed landmark correspondence.');
    }
    const seed = seedById.get(item.landmarkId);
    if (!seed || item.viewId !== seed.viewId || item.poseId !== seed.poseId ||
        item.partId !== seed.partId || (item.surfaceLayerId ?? null) !== (seed.surfaceLayerId ?? null)) {
      throw new Error('Reviewed correspondence does not match the selected 2D reference landmark.');
    }
    const mesh = meshById.get(item.meshId);
    if (!mesh || !Number.isSafeInteger(item.triangleIndex) || item.triangleIndex < 0 ||
        item.triangleIndex >= mesh.triangleCount ||
        !Array.isArray(item.barycentric) || item.barycentric.length !== 3 ||
        !item.barycentric.every(value => Number.isFinite(value) && value >= 0 && value <= 1) ||
        Math.abs(item.barycentric.reduce((sum, value) => sum + value, 0) - 1) > 1e-5 ||
        !Array.isArray(item.position) || item.position.length !== 3 ||
        !item.position.every(Number.isFinite) || !Number.isFinite(item.radius) || item.radius <= 0) {
      throw new Error('Reviewed correspondence references invalid mesh geometry coordinates.');
    }
    seen.add(item.landmarkId);
    const triangleKey = item.meshId + ':' + item.triangleIndex;
    triangles.add(triangleKey);
    const addReviewed = (target: Map<string, { landmarks: number; triangles: Set<string> }>, id: string | null | undefined) => {
      if (!id) return;
      const current = target.get(id) ?? { landmarks: 0, triangles: new Set<string>() };
      current.landmarks++;
      current.triangles.add(triangleKey);
      target.set(id, current);
    };
    addReviewed(reviewedByPart, item.partId);
    addReviewed(reviewedBySurfaceLayer, item.surfaceLayerId);
  }
  return {
    sidecarProvided: true,
    reviewedLandmarks: seen.size,
    referenceLandmarksWithoutReview: seeds.length - seen.size,
    reviewedTriangles: triangles.size,
    landmarkIds: [...seen].sort(),
    reviewedByPart: Object.fromEntries([...reviewedByPart].map(([id, value]) => [id, { landmarks: value.landmarks, triangles: value.triangles.size }])),
    reviewedBySurfaceLayer: Object.fromEntries([...reviewedBySurfaceLayer].map(([id, value]) => [id, { landmarks: value.landmarks, triangles: value.triangles.size }])) ,
  };
}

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
  const landmarkCorrespondence = validateCorrespondenceSidecar(side, form, seeds);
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
  const rows = (entries: Array<{id:string;label:string}>, refs: Map<string,Evidence>, topology: Map<string,Topology>, reviewed: Record<string, { landmarks: number; triangles: number }>) =>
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
        triangleCount, meshIds: [...(mesh?.meshes ?? [])].sort(),
        reviewedLandmarkCount: reviewed[entry.id]?.landmarks ?? 0,
        reviewedTriangleCount: reviewed[entry.id]?.triangles ?? 0,
        status,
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
    landmarkCorrespondence,
    parts: rows(catalog.parts, partEvidence, partTopology, landmarkCorrespondence.reviewedByPart),
    surfaceLayers: rows(catalog.surfaceLayers, layerEvidence, layerTopology, landmarkCorrespondence.reviewedBySurfaceLayer),
  };
}

/**
 * Joins confirmed 2D landmarks with semantic 3D topology and, when supplied,
 * source-bound manually reviewed surface correspondences. The sidecar check
 * validates hashes, identity, landmark metadata, mesh IDs and triangle bounds;
 * it does not re-open or geometrically compare the live model.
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
  compareClusterCharacterForms(input.catalog, input.animal.manifest, input.humanoid.manifest);
  const animal = buildSide(input.animal, 'animal', input.catalog);
  const humanoid = buildSide(input.humanoid, 'humanoid', input.catalog);
  return {
    characterId: input.catalog.characterId, avatarId: animal.avatarId, animal, humanoid,
    policy: 'read-only', automaticCorrespondenceCreated: false, geometryCompared: false,
  };
}
