/** Canonical SHA-256 fingerprint for a mesh's ordered local-space XYZ coordinates. */
export async function fingerprintMeshGeometry(positions: ArrayLike<number>): Promise<string> {
  if (!positions || !Number.isSafeInteger(positions.length) || positions.length < 9 || positions.length % 3 !== 0) {
    throw new Error('Mesh geometry fingerprint requires complete XYZ vertex triples.');
  }
  const bytes = new Uint8Array(8 + positions.length * 8);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x504b4348, false);
  view.setUint32(4, positions.length, false);
  for (let index = 0; index < positions.length; index++) {
    const value = positions[index];
    if (!Number.isFinite(value)) throw new Error('Mesh geometry fingerprint rejects non-finite coordinates.');
    view.setFloat64(8 + index * 8, Object.is(value, -0) ? 0 : value, true);
  }
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, '0')).join('');
}
