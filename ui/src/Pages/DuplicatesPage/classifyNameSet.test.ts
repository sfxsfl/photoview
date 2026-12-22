import { classifyNameSet, NameSetMedia } from './classifyNameSet'

const file = (
  id: string,
  checksum: string | null,
  fileSize: number | null,
  exif: NameSetMedia['exif'] = {
    camera: 'Pixel 7',
    maker: 'Google',
    dateShot: '2024-05-01T10:00:00Z',
  },
  highRes = { width: 4000, height: 3000 }
): NameSetMedia => ({
  id,
  path: `/photos/${id}/IMG_1.jpg`,
  checksum,
  fileSize,
  highRes,
  exif,
})

test('identical files: keep one, the others are copies', () => {
  const result = classifyNameSet([file('a', 'x', 10), file('b', 'x', 10)])
  expect(result.verdict).toBe('identical')
  expect(result.proposedKeepId).toBe('a')
  expect(result.status).toEqual({ a: 'keep', b: 'identical' })
  expect(result.canTrashOthers).toBe(true)
  expect(result.copyIds).toEqual(['b'])
})

test('versions of the same shot: the largest file is proposed', () => {
  const result = classifyNameSet([
    file('small', 's', 200_000, undefined, { width: 1600, height: 1200 }),
    file('big', 'b', 5_000_000),
    file('copy', 'b', 5_000_000),
  ])
  expect(result.verdict).toBe('same_shot')
  expect(result.proposedKeepId).toBe('big')
  expect(result.status).toEqual({
    small: 'smaller',
    big: 'keep',
    copy: 'identical',
  })
  expect(result.canTrashOthers).toBe(true)
})

test('keeping another file than proposed marks the larger one', () => {
  const result = classifyNameSet(
    [file('small', 's', 200), file('big', 'b', 5000)],
    'small'
  )
  expect(result.proposedKeepId).toBe('big')
  expect(result.status).toEqual({ small: 'keep', big: 'larger' })
})

test('the same size falls back to the resolution', () => {
  const result = classifyNameSet([
    file('low', 'l', 100, undefined, { width: 10, height: 10 }),
    file('high', 'h', 100, undefined, { width: 20, height: 20 }),
  ])
  expect(result.proposedKeepId).toBe('high')
})

test('different cameras or times are different photos', () => {
  const other = {
    camera: 'EOS 5D',
    maker: 'Canon',
    dateShot: '2010-01-01T08:00:00Z',
  }
  const result = classifyNameSet([
    file('a', 'x', 10),
    file('b', 'y', 20, other),
  ])
  expect(result.verdict).toBe('different')
  // no file is proposed to keep: both are photos of their own
  expect(result.status).toEqual({ a: 'other', b: 'other' })
  expect(result.canTrashOthers).toBe(false)
  expect(result.copyIds).toEqual([])
})

test('identical copies among different photos can still go', () => {
  const other = {
    camera: 'EOS 5D',
    maker: 'Canon',
    dateShot: '2010-01-01T08:00:00Z',
  }
  const result = classifyNameSet([
    file('other', 'y', 99, other),
    file('a', 'x', 10, null),
    file('copy', 'x', 10, null),
  ])
  expect(result.verdict).toBe('different')
  expect(result.status).toEqual({
    other: 'other',
    a: 'other',
    copy: 'identical',
  })
  expect(result.copyIds).toEqual(['copy'])
})

test('files without EXIF data cannot be matched', () => {
  const result = classifyNameSet([
    file('a', 'x', 10, null),
    file('b', 'y', 20, null),
  ])
  expect(result.verdict).toBe('different')
  expect(result.canTrashOthers).toBe(false)
})

test('a missing checksum leaves the set undecided', () => {
  const result = classifyNameSet([file('a', 'x', 10), file('b', null, null)])
  expect(result.verdict).toBe('unknown')
  expect(result.status.b).toBe('unknown')
  expect(result.canTrashOthers).toBe(false)
})
