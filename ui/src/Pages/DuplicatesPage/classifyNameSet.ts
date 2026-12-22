/** What a file of a set found by file name looks like, as far as the classification needs it */
export type NameSetMedia = {
  id: string
  path: string
  checksum: string | null
  fileSize: number | null
  highRes: { width: number; height: number } | null
  exif: {
    camera: string | null
    maker: string | null
    dateShot: string | null
  } | null
}

/**
 * - identical: all files have the same content
 * - same_shot: different files of the same shot (same camera and time), e.g. resized or edited
 * - different: probably different photos, e.g. two cameras that both name a photo IMG_0001.jpg
 * - unknown: the checksum of a file is not known yet
 */
export type NameSetVerdict = 'identical' | 'same_shot' | 'different' | 'unknown'

/**
 * - keep: the file to keep
 * - identical: same content as the file to keep
 * - smaller: another version of the same shot, not larger than the file to keep
 * - larger: another version of the same shot, larger than the file to keep
 * - other: a file that may be a different photo
 * - unknown: checksum not known yet
 */
export type NameSetStatus =
  | 'keep'
  | 'identical'
  | 'smaller'
  | 'larger'
  | 'other'
  | 'unknown'

export type NameSetAnalysis = {
  verdict: NameSetVerdict
  /** The largest file: the most bytes, then the most pixels */
  proposedKeepId: string
  status: Record<string, NameSetStatus>
  /**
   * Whether one file is kept and all others may go to the trash together:
   * only when all files are the same shot
   */
  canTrashOthers: boolean
  /**
   * Files with the same content as another file of the set, that is kept:
   * they can always go to the trash
   */
  copyIds: string[]
}

const pixels = (media: NameSetMedia) =>
  media.highRes ? media.highRes.width * media.highRes.height : 0

const isLarger = (a: NameSetMedia, b: NameSetMedia) =>
  (a.fileSize ?? -1) > (b.fileSize ?? -1) ||
  ((a.fileSize ?? -1) === (b.fileSize ?? -1) && pixels(a) > pixels(b))

// A shot is the camera and the second it was taken
const shotOf = (media: NameSetMedia) => {
  const exif = media.exif
  if (!exif?.dateShot || !exif.camera) return null
  const time = new Date(exif.dateShot).getTime()
  if (isNaN(time)) return null
  return `${exif.maker ?? ''}|${exif.camera}|${Math.floor(time / 1000)}`
}

export const classifyNameSet = (
  media: NameSetMedia[],
  keepId?: string
): NameSetAnalysis => {
  const proposed = media.reduce((best, m) => (isLarger(m, best) ? m : best))
  const keep = media.find(m => m.id === keepId) ?? proposed

  let verdict: NameSetVerdict
  if (
    media.every(m => m.checksum !== null && m.checksum === media[0].checksum)
  ) {
    verdict = 'identical'
  } else if (media.some(m => m.checksum === null)) {
    verdict = 'unknown'
  } else {
    const shots = media.map(shotOf)
    verdict =
      shots[0] !== null && shots.every(shot => shot === shots[0])
        ? 'same_shot'
        : 'different'
  }
  const canTrashOthers = verdict === 'identical' || verdict === 'same_shot'

  // Of each group of identical files one stays: the file to keep if it is
  // one of them, otherwise the first one
  const leaders = new Map<string, string>()
  if (keep.checksum !== null) leaders.set(keep.checksum, keep.id)
  for (const m of media) {
    if (m.checksum !== null && !leaders.has(m.checksum))
      leaders.set(m.checksum, m.id)
  }

  const status: Record<string, NameSetStatus> = {}
  const copyIds: string[] = []
  for (const m of media) {
    const isCopy = m.checksum !== null && leaders.get(m.checksum) !== m.id
    if (isCopy) copyIds.push(m.id)

    if (canTrashOthers && m.id === keep.id) status[m.id] = 'keep'
    else if (m.checksum === null) status[m.id] = 'unknown'
    else if (isCopy) status[m.id] = 'identical'
    else if (verdict === 'same_shot')
      status[m.id] = isLarger(m, keep) ? 'larger' : 'smaller'
    else status[m.id] = 'other'
  }

  return {
    verdict,
    proposedKeepId: proposed.id,
    status,
    canTrashOthers,
    copyIds,
  }
}
