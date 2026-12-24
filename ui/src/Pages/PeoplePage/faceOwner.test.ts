import { faceOwner, sameFaceOwner } from './faceOwner'

test('persons of one owner', () => {
  const family = { id: '1', ownerGroupName: 'Family' }
  const ownA = { id: '2', ownerGroupName: null }
  const ownB = { id: '3' }

  expect(faceOwner(family)).toBe('Family')
  expect(faceOwner(ownB)).toBeNull()
  expect(sameFaceOwner(ownA, ownB)).toBe(true)
  expect(sameFaceOwner(family, ownA)).toBe(false)
  expect(sameFaceOwner(family, { ownerGroupName: 'Family' })).toBe(true)
})
