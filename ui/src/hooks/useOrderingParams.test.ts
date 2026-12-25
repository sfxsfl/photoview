import { act, renderHook } from '@testing-library/react'
import { OrderDirection } from '../__generated__/globalTypes'
import useOrderingParams from './useOrderingParams'
import { UrlParams } from './useURLParameters'

const urlParams = (params: Record<string, string>): UrlParams => ({
  getParam: (key: string, defaultValue: string | null = null) =>
    params[key] ?? defaultValue,
  setParam: vi.fn(),
  setParams: vi.fn(),
})

test('photos by date show the newest first', () => {
  const { result } = renderHook(() => useOrderingParams(urlParams({})))
  expect(result.current.orderBy).toBe('date_shot')
  expect(result.current.orderDirection).toBe(OrderDirection.DESC)
})

test('other orders start ascending', () => {
  const { result } = renderHook(() =>
    useOrderingParams(urlParams({ orderBy: 'title' }))
  )
  expect(result.current.orderDirection).toBe(OrderDirection.ASC)
})

test('a chosen direction wins', () => {
  const { result } = renderHook(() =>
    useOrderingParams(urlParams({ orderDirection: 'ASC' }))
  )
  expect(result.current.orderDirection).toBe(OrderDirection.ASC)
})

test('the random order gets a new seed each time it is chosen', () => {
  const params = urlParams({ orderBy: 'random', seed: '42' })
  const { result } = renderHook(() => useOrderingParams(params))
  expect(result.current.seed).toBe(42)

  act(() => result.current.setOrdering({ orderBy: 'random' }))
  const set = vi.mocked(params.setParams).mock.calls[0][0]
  expect(set[0]).toEqual({ key: 'orderBy', value: 'random' })
  expect(set[1].key).toBe('seed')
  expect(Number(set[1].value)).toBeGreaterThan(0)

  act(() => result.current.setOrdering({ orderBy: 'title' }))
  expect(vi.mocked(params.setParams).mock.calls[1][0]).toEqual([
    { key: 'orderBy', value: 'title' },
    { key: 'seed', value: null },
  ])
})
