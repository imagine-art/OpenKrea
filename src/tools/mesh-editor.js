export const meshHistoryLimit = 32
export const meshLayerId = (id) => typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id) ? id : null

// Keep one copy of each picture shared by multiple edits. The same archive
// serves both saved projects and editable layers sent to Realtime.
export function archiveMesh({ states, index }, current) {
  states[index] = current
  const images = new Map()
  function reference(source) {
    if (!source) return null
    if (!images.has(source)) images.set(source, { source })
    return images.get(source)
  }
  return {
    index,
    states: states.map(({ front, right, top, ...data }) => ({
      ...data, front: reference(front), right: reference(right), top: reference(top),
    })),
  }
}

export function reopenMesh(value, defaults) {
  // OrbitControls saved a single document or an archive of shared pictures.
  // The first model-viewer projects stored their history under revisions.
  const { index, states } = value.revisions || (value.states ? value : { index: 0, states: [value] })
  if (!Number.isInteger(index) || !states[index] || states.length > meshHistoryLimit + 1)
    throw Error('Could not open this version. Try a different project.')
  const source = (picture) => picture?.source ?? picture
  return {
    index,
    states: states.map(({ front, right, top, ...data }) => ({
      ...defaults, ...data, paid: defaults.paid,
      front: source(front) ?? defaults.front, right: source(right), top: source(top),
      views: data.views ?? value.viewsOpen ?? !!right,
    })),
  }
}

// A layer in Realtime holds an older copy of a project. Give the copy its own
// ids, so that saving it never replaces work done in the project since.
export function separateMesh(value) {
  if (!value.states) return value
  const ids = new Map()
  const separate = (id) => {
    if (!ids.has(id)) ids.set(id, crypto.randomUUID())
    return ids.get(id)
  }
  return {
    ...value,
    states: value.states.map((state) =>
      state.projectId ? { ...state, projectId: separate(state.projectId) } : state),
  }
}
