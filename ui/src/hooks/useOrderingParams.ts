import { useCallback } from 'react'
import { OrderDirection } from '../__generated__/globalTypes'
import { UrlKeyValuePair, UrlParams } from './useURLParameters'

/** The orderBy that shuffles photos; choosing it again shuffles them again */
export const RANDOM_ORDER = 'random'

const newSeed = () => Math.floor(Math.random() * 1_000_000) + 1

export type MediaOrdering = {
  orderBy: string | null
  orderDirection: OrderDirection | null
}

export type SetOrderingFn = (args: {
  orderBy?: string
  orderDirection?: OrderDirection
}) => void

function useOrderingParams(
  { getParam, setParams }: UrlParams,
  defaultOrderBy = 'date_shot'
) {
  const rawOrderBy = getParam('orderBy', defaultOrderBy)
  const orderBy =
    rawOrderBy === null || rawOrderBy === '' ? defaultOrderBy : rawOrderBy

  // photos by the date they were taken: the newest first
  const defaultDirection =
    orderBy === 'date_shot' ? OrderDirection.DESC : OrderDirection.ASC

  const rawOrderDir = getParam('orderDirection', defaultDirection)
  const orderDirection = Object.values(OrderDirection).includes(
    rawOrderDir as OrderDirection
  )
    ? (rawOrderDir as OrderDirection)
    : defaultDirection

  const setOrdering: SetOrderingFn = useCallback(
    ({ orderBy, orderDirection }) => {
      const updatedParams: UrlKeyValuePair[] = []
      if (orderBy !== undefined) {
        updatedParams.push({ key: 'orderBy', value: orderBy })
        updatedParams.push({
          key: 'seed',
          value: orderBy === RANDOM_ORDER ? `${newSeed()}` : null,
        })
      }
      if (orderDirection !== undefined) {
        updatedParams.push({ key: 'orderDirection', value: orderDirection })
      }

      setParams(updatedParams)
    },
    [setParams]
  )

  // the random order of orderBy RANDOM_ORDER
  const seed = parseInt(getParam('seed') ?? '') || 1

  return {
    orderBy,
    orderDirection,
    seed,
    setOrdering,
  }
}

export default useOrderingParams
