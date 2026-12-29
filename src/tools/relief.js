import * as THREE from 'three'
import { surface } from './references.js'

// Shared by the browser preview and the workflow file outlet. Keep the
// existing 128×128 cells, UVs, color space and source aspect ratio.
export function buildRelief(image, cells = 128) {
  const side = cells + 1
  const geometry = new THREE.PlaneGeometry(3, 3, cells, cells)
  const material = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.73 })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Relief'
  const sample = surface(side, side)
  const ctx = sample.getContext('2d')
  ctx.drawImage(image, 0, 0, side, side)
  const data = ctx.getImageData(0, 0, side, side).data
  const heights = Float32Array.from(
    { length: side * side },
    (_, i) =>
      (data[i * 4] * 0.2126 + data[i * 4 + 1] * 0.7152 + data[i * 4 + 2] * 0.0722) / 255 - 0.5,
  )
  const ratio = image.width / image.height
  mesh.scale.set(Math.min(1, ratio), Math.min(1, 1 / ratio), 1)
  const texture = new THREE.Texture(image)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.needsUpdate = true
  function update(depth = 45, mode = 'Textured') {
    const attr = geometry.getAttribute('position')
    for (let i = 0; i < attr.count; i++) attr.setZ(i, (heights[i] * depth) / 100)
    attr.needsUpdate = true
    geometry.computeVertexNormals()
    geometry.computeBoundingSphere()
    material.map = mode === 'Textured' ? texture : null
    material.wireframe = mode === 'Wireframe'
    material.needsUpdate = true
    mesh.updateMatrixWorld()
  }
  function dispose() {
    geometry.dispose()
    texture.dispose()
    material.dispose()
  }
  return { mesh, update, dispose }
}

export async function exportRelief(image, format, depth = 45, mode = 'Textured') {
  const model = buildRelief(image)
  try {
    model.update(depth, mode)
    return await exportMesh(model.mesh, format)
  } finally {
    model.dispose()
  }
}

export async function exportMesh(mesh, format) {
  switch (format) {
    case 'GLB': {
      const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js')
      const bytes = await new GLTFExporter().parseAsync(mesh, { binary: true })
      return new Blob([bytes], { type: 'model/gltf-binary' })
    }
    case 'STL': {
      const { STLExporter } = await import('three/addons/exporters/STLExporter.js')
      return new Blob([new STLExporter().parse(mesh, { binary: true })], { type: 'model/stl' })
    }
    case 'OBJ': {
      const { OBJExporter } = await import('three/addons/exporters/OBJExporter.js')
      return new Blob([new OBJExporter().parse(mesh)], { type: 'model/obj' })
    }
    case 'PLY': {
      const { PLYExporter } = await import('three/addons/exporters/PLYExporter.js')
      const bytes = new PLYExporter().parse(mesh, undefined, { binary: true, littleEndian: true })
      if (!bytes) throw Error('Could not write this mesh.')
      return new Blob([bytes], { type: 'model/ply' })
    }
    case 'FBX': {
      const { FBXExporter } = await import('@comfyorg/fbx-exporter-three')
      const bytes = await new FBXExporter().parseAsync(mesh)
      return new Blob([bytes], { type: 'model/fbx' })
    }
    default:
      throw Error('Choose a mesh format.')
  }
}
