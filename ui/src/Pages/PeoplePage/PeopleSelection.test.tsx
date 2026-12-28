import { act, renderHook } from '@testing-library/react'
import { mergeTarget, Person, usePeopleSelection } from './PeopleSelection'

describe('usePeopleSelection', () => {
  test('Shift marks all from the last one marked', () => {
    const { result } = renderHook(() =>
      usePeopleSelection(['a', 'b', 'c', 'd', 'e'])
    )
    act(() => result.current.toggle('b', false))
    act(() => result.current.toggle('d', true))
    expect([...result.current.selected].sort()).toEqual(['b', 'c', 'd'])

    act(() => result.current.toggle('c', false))
    expect([...result.current.selected].sort()).toEqual(['b', 'd'])
    act(() => result.current.toggle('a', true))
    expect([...result.current.selected].sort()).toEqual(['a', 'b', 'c', 'd'])

    act(() => result.current.selectOnly('e'))
    expect([...result.current.selected]).toEqual(['e'])
    act(() => result.current.clear())
    expect(result.current.selected.size).toBe(0)
  })
})

describe('mergeTarget', () => {
  const person = (id: string, label: string | null, count: number) =>
    ({ id, label, imageFaceCount: count } as Person)
  test('a named person with the most photos', () => {
    expect(
      mergeTarget([
        person('1', null, 50),
        person('2', 'Alicia', 3),
        person('3', 'Mike', 7),
      ]).id
    ).toBe('3')
    expect(mergeTarget([person('1', null, 5), person('2', null, 9)]).id).toBe(
      '2'
    )
  })
})
