import { renderHook } from '@testing-library/react'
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
