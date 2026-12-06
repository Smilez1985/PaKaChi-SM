import * as THREE from 'three';
import type { LocalDeformationProposal } from './cluster-landmark-local-deformation.ts';
import type { DeformationTopologyReport } from './cluster-landmark-deformation-validation.ts';

export interface LandmarkGeometryPreviewHandle {
  readonly meshId: string;
  readonly vertexCount: number;
  readonly sourceGeometryMutated: false;
  readonly exportable: false;
  restore(): void;
}

/**
 * Temporarily displays a topology-validated deformation on a disposable geometry
 * clone. The caller must resolve meshId against the current source-bound inventory.
 * The source geometry object is restored exactly; this preview is never exportable.
 */
export function applyValidatedLandmarkGeometryPreview(
  mesh: THREE.Mesh,
  meshId: string,
  sourceAssetSha256: string,
  proposal: LocalDeformationProposal,
  report: DeformationTopologyReport,
): LandmarkGeometryPreviewHandle {
  if (!mesh || !mesh.isMesh || !mesh.geometry || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(meshId) ||
      !/^[a-f0-9]{64}$/.test(sourceAssetSha256) || !proposal || !report ||
      report.status !== 'safe-for-human-review' || report.exportable !== false ||
      report.sourceGeometryMutated !== false || proposal.exportable !== false ||
      proposal.sourceGeometryMutated !== false || proposal.topologyValidated !== false ||
      proposal.meshId !== meshId || report.meshId !== meshId ||
      proposal.sourceAssetSha256 !== sourceAssetSha256 || report.sourceAssetSha256 !== sourceAssetSha256 ||
      proposal.avatarId !== report.avatarId || proposal.formId !== report.formId ||
      proposal.form !== report.form || proposal.poseId !== report.poseId ||
      proposal.sourceImageSha256 !== report.sourceImageSha256 ||
      !/^[a-f0-9]{64}$/.test(proposal.sourceGeometrySha256) ||
      proposal.sourceGeometrySha256 !== report.sourceGeometrySha256) {
    throw new Error('Deformation preview is not bound to a safe, matching source mesh and topology report.');
  }
  const sourceGeometry = mesh.geometry;
  const sourcePosition = sourceGeometry.getAttribute('position');
  if (!sourcePosition || sourcePosition.itemSize !== 3 || sourcePosition.count !== proposal.positions.length ||
      proposal.displacements.length !== proposal.positions.length) {
    throw new Error('Deformation preview vertex layout does not match the selected mesh.');
  }
  for (let vertex = 0; vertex < sourcePosition.count; vertex++) {
    const p = proposal.positions[vertex]!, d = proposal.displacements[vertex]!;
    if (p.length !== 3 || d.length !== 3 || !p.every(Number.isFinite) || !d.every(Number.isFinite)) {
      throw new Error('Deformation preview contains invalid vertex data.');
    }
    const source = [sourcePosition.getX(vertex), sourcePosition.getY(vertex), sourcePosition.getZ(vertex)];
    for (let axis = 0; axis < 3; axis++) {
      const expected = source[axis]! + d[axis]!;
      if (Math.abs(expected - p[axis]!) > 1e-5 * Math.max(1, Math.abs(expected), Math.abs(p[axis]!))) {
        throw new Error('Deformation preview no longer matches the current source geometry.');
      }
    }
  }

  const previewGeometry = sourceGeometry.clone();
  const positions = new Float32Array(proposal.positions.length * 3);
  proposal.positions.forEach((point, index) => {
    positions[index * 3] = point[0];
    positions[index * 3 + 1] = point[1];
    positions[index * 3 + 2] = point[2];
  });
  previewGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  previewGeometry.computeVertexNormals();
  previewGeometry.computeBoundingBox();
  previewGeometry.computeBoundingSphere();
  mesh.geometry = previewGeometry;

  let active = true;
  return {
    meshId, vertexCount: sourcePosition.count,
    sourceGeometryMutated: false, exportable: false,
    restore() {
      if (!active) return;
      active = false;
      if (mesh.geometry === previewGeometry) mesh.geometry = sourceGeometry;
      previewGeometry.dispose();
    },
  };
}
