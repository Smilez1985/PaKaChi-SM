import { auditMeshTopology } from './mesh-topology-audit.ts';
import { checkSurfaceIntersections } from './surface-intersections.ts';
import type { LocalDeformationProposal } from './cluster-landmark-local-deformation.ts';
import { fingerprintMeshGeometry } from './mesh-geometry-fingerprint.ts';

export type DeformationTopologyStatus = 'safe-for-human-review' | 'rejected' | 'inconclusive';
export interface DeformationTopologyReport {
  status: DeformationTopologyStatus;
  meshId: string;
  avatarId: string;
  formId: string;
  form: 'animal' | 'humanoid';
  poseId: string;
  sourceAssetSha256: string;
  sourceImageSha256: string;
  sourceGeometrySha256: string;
  baseline: ReturnType<typeof auditMeshTopology>;
  proposed: ReturnType<typeof auditMeshTopology> | null;
  baselineIntersections: ReturnType<typeof checkSurfaceIntersections>;
  proposedIntersections: ReturnType<typeof checkSurfaceIntersections> | null;
  flippedFaceCount: number;
  reasons: string[];
  sourceGeometryMutated: false;
  exportable: false;
}

/**
 * Strictly compares a preview deformation with its source mesh. A clean result
 * only permits human review; it never enables GLB export or mutates either input.
 * Existing source self-intersections and unresolved collision checks fail closed.
 */
export async function validateLocalDeformationTopology(
  sourcePositions: ArrayLike<number>,
  index: ArrayLike<number> | null,
  proposal: LocalDeformationProposal,
): Promise<DeformationTopologyReport> {
  if (!proposal || !Array.isArray(proposal.sourcePositions) || !Array.isArray(proposal.positions) || !Array.isArray(proposal.displacements) ||
      proposal.sourcePositions.length * 3 !== sourcePositions.length ||
      !Number.isInteger(sourcePositions.length / 3) ||
      proposal.positions.length * 3 !== sourcePositions.length ||
      !Number.isInteger((index?.length ?? sourcePositions.length / 3) / 3) ||
      !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(proposal.meshId) ||
      !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(proposal.avatarId) ||
      !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(proposal.formId) ||
      !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(proposal.poseId) ||
      !/^[a-f0-9]{64}$/.test(proposal.sourceAssetSha256) ||
      !/^[a-f0-9]{64}$/.test(proposal.sourceImageSha256) ||
      !/^[a-f0-9]{64}$/.test(proposal.sourceGeometrySha256) ||
      !['animal', 'humanoid'].includes(proposal.form)) {
    throw new Error('Invalid deformation proposal identity or mesh layout.');
  }
  const sourceGeometrySha256 = await fingerprintMeshGeometry(sourcePositions);
  if (sourceGeometrySha256 !== proposal.sourceGeometrySha256) {
    throw new Error('Proposal source geometry fingerprint does not match the currently loaded mesh.');
  }
  const vertices = sourcePositions.length / 3;
  for (let vertex = 0; vertex < vertices; vertex++) {
    const retained = proposal.sourcePositions[vertex];
    if (!Array.isArray(retained) || retained.length !== 3 || !retained.every(Number.isFinite)) {
      throw new Error('Proposal retained source vertex snapshot is invalid.');
    }
    for (let axis = 0; axis < 3; axis++) {
      if (retained[axis] !== sourcePositions[vertex * 3 + axis]) {
        throw new Error('Proposal retained source vertex snapshot does not match the fingerprinted source geometry.');
      }
    }
  }
  const proposedFlat: number[] = [];
  let measuredMaximum = 0;
  for (let vertex = 0; vertex < vertices; vertex++) {
    const p = proposal.positions[vertex];
    const d = proposal.displacements[vertex];
    if (!p || !d || p.length !== 3 || d.length !== 3 ||
        !p.every(Number.isFinite) || !d.every(Number.isFinite)) {
      throw new Error('Invalid proposed vertex or displacement.');
    }
    const source = [sourcePositions[vertex * 3], sourcePositions[vertex * 3 + 1], sourcePositions[vertex * 3 + 2]];
    if (!source.every(Number.isFinite)) throw new Error('Invalid source vertex.');
    const magnitude = Math.hypot(d[0], d[1], d[2]);
    measuredMaximum = Math.max(measuredMaximum, magnitude);
    for (let axis = 0; axis < 3; axis++) {
      const expected = source[axis] + d[axis];
      if (Math.abs(expected - p[axis]) > 1e-9 * Math.max(1, Math.abs(expected), Math.abs(p[axis]))) {
        throw new Error('Proposal positions do not match their displacement field.');
      }
      proposedFlat.push(p[axis]);
    }
  }
  if (!Number.isFinite(proposal.configuredMaxDisplacement) ||
      proposal.configuredMaxDisplacement <= 0 ||
      measuredMaximum > proposal.configuredMaxDisplacement + 1e-10 ||
      Math.abs(measuredMaximum - proposal.maxDisplacement) > 1e-9 * Math.max(1, measuredMaximum)) {
    throw new Error('Proposal exceeds or misreports its displacement bound.');
  }

  const baseline = auditMeshTopology(sourcePositions, index);
  const proposed = auditMeshTopology(proposedFlat, index);
  const baselineIntersections = checkSurfaceIntersections(sourcePositions, index);
  const proposedIntersections = checkSurfaceIntersections(proposedFlat, index);
  let flippedFaceCount = 0;
  const triangleCount = index?.length ?? vertices;
  const at = (corner: number) => index ? index[corner] : corner;
  for (let face = 0; face < triangleCount / 3; face++) {
    const ids = [at(face * 3), at(face * 3 + 1), at(face * 3 + 2)];
    if (ids.some(id => !Number.isInteger(id) || id < 0 || id >= vertices)) continue;
    const normal = (positions: ArrayLike<number>) => {
      const a = ids[0] * 3, b = ids[1] * 3, c = ids[2] * 3;
      const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
      const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
      return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    };
    const before = normal(sourcePositions), after = normal(proposedFlat);
    if (before.every(Number.isFinite) && after.every(Number.isFinite) &&
        Math.hypot(...before) > 1e-12 && Math.hypot(...after) > 1e-12 &&
        before[0] * after[0] + before[1] * after[1] + before[2] * after[2] <= 0) flippedFaceCount++;
  }

  const reasons: string[] = [];
  if (baseline.invalidIndices || baseline.nonFiniteTriangles || baseline.zeroAreaTriangles) reasons.push('baseline-invalid-geometry');
  if (proposed.invalidIndices || proposed.nonFiniteTriangles || proposed.zeroAreaTriangles) reasons.push('proposed-degenerate-or-invalid-geometry');
  if (proposed.duplicateFaces > baseline.duplicateFaces ||
      proposed.coincidentFaces > baseline.coincidentFaces ||
      proposed.nonManifoldEdges > baseline.nonManifoldEdges ||
      proposed.inconsistentWindingEdges > baseline.inconsistentWindingEdges) reasons.push('topology-regression');
  if (flippedFaceCount) reasons.push('face-normal-flip');
  if (!baselineIntersections.checked || baselineIntersections.intersections) reasons.push('baseline-intersection-unresolved');
  if (!proposedIntersections.checked || proposedIntersections.intersections) reasons.push('proposed-intersection-or-unresolved-contact');

  const unresolved = reasons.some(reason => reason.includes('unresolved'));
  const definitiveRejection = reasons.some(reason => !reason.includes('unresolved'));
  return {
    // A proven topology defect is a rejection even if collision analysis also
    // cannot complete (for example, because the proposal collapsed a face).
    status: definitiveRejection ? 'rejected' : unresolved ? 'inconclusive' : 'safe-for-human-review',
    meshId: proposal.meshId, avatarId: proposal.avatarId, formId: proposal.formId,
    form: proposal.form, poseId: proposal.poseId,
    sourceAssetSha256: proposal.sourceAssetSha256, sourceImageSha256: proposal.sourceImageSha256,
    sourceGeometrySha256,
    baseline, proposed, baselineIntersections, proposedIntersections,
    flippedFaceCount, reasons, sourceGeometryMutated: false, exportable: false,
  };
}
