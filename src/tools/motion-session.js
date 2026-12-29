// The local project retains undo and redo. The portable JSON contains only
// the current timeline, so it never shares deleted pictures or recordings.
export function saveMotionSession(project, history, redo) {
  const assets = new Map()
  const pack = (item) => {
    if (!item.src) return item
    if (!assets.has(item.src)) assets.set(item.src, { src: item.src })
    const { src, ...rest } = item
    return { ...rest, asset: assets.get(src) }
  }
  const packState = ({ data, ...state }) => ({
    ...state,
    data: {
      ...data,
      layers: data.layers.map(pack),
      ...(data.audio ? { audio: pack(data.audio) } : {}),
      ...(data.extraAudio ? { extraAudio: data.extraAudio.map(pack) } : {}),
    },
  })
  return {
    ...project,
    history: history.map(packState),
    redo: redo.map(packState),
  }
}

export function restoreMotionSession(record, history, redo) {
  const unpack = ({ asset, ...rest }) => asset ? { ...rest, src: asset.src } : rest
  const unpackState = ({ data, ...state }) => ({
    ...state,
    data: {
      ...data,
      layers: data.layers.map(unpack),
      ...(data.audio ? { audio: unpack(data.audio) } : {}),
      ...(data.extraAudio ? { extraAudio: data.extraAudio.map(unpack) } : {}),
    },
  })
  history.splice(0, history.length, ...(record.history || []).map(unpackState))
  redo.splice(0, redo.length, ...(record.redo || []).map(unpackState))
}
