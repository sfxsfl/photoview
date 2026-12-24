import { PhotoOrder } from '../../__generated__/globalTypes'
import useURLParameters from '../../hooks/useURLParameters'
import { newSeed } from './PhotoOrderControl'

/** The order and year of a photo list, kept in the page's URL. */
const usePhotoOrderParams = () => {
  const { getParam, setParams } = useURLParameters()

  const orderParam = getParam('order')
  const order =
    orderParam == 'oldest'
      ? PhotoOrder.OLDEST_FIRST
      : orderParam == 'random'
      ? PhotoOrder.RANDOM
      : PhotoOrder.NEWEST_FIRST
  const seed = parseInt(getParam('seed') ?? '') || 1
  const setOrder = (value: PhotoOrder) =>
    setParams([
      {
        key: 'order',
        value:
          value == PhotoOrder.OLDEST_FIRST
            ? 'oldest'
            : value == PhotoOrder.RANDOM
            ? 'random'
            : null,
      },
      {
        key: 'seed',
        value: value == PhotoOrder.RANDOM ? `${newSeed()}` : null,
      },
    ])
  const year = parseInt(getParam('year') ?? '') || null
  const setYear = (value: number | null) =>
    setParams([{ key: 'year', value: value === null ? null : `${value}` }])
  const reshuffle = () => setParams([{ key: 'seed', value: `${newSeed()}` }])

  return { order, seed, setOrder, year, setYear, reshuffle }
}

export default usePhotoOrderParams
