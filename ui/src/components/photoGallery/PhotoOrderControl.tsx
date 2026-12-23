import React from 'react'
import { useTranslation } from 'react-i18next'
import Dropdown from '../../primitives/form/Dropdown'
import { Button } from '../../primitives/form/Input'
import { PhotoOrder } from '../../__generated__/globalTypes'

/** A seed for a new random order */
export const newSeed = () => Math.floor(Math.random() * 1_000_000) + 1

type PhotoOrderControlProps = {
  order: PhotoOrder
  setOrder(order: PhotoOrder): void
  /** show another random selection */
  reshuffle(): void
  /** show the word "Order" above the list; without it, only screen readers get it */
  showLabel?: boolean
}

/** Sort photos by the date they were taken, or show them in a random order. */
const PhotoOrderControl = ({
  order,
  setOrder,
  reshuffle,
  showLabel = true,
}: PhotoOrderControlProps) => {
  const { t } = useTranslation()

  return (
    <fieldset>
      <legend
        id="photo-order-label"
        className={showLabel ? 'inline-block mb-1' : 'sr-only'}
      >
        {t('photo_order.label', 'Order')}
      </legend>
      <div className="flex gap-2 items-center">
        <Dropdown
          aria-labelledby="photo-order-label"
          value={order}
          setSelected={value => setOrder(value as PhotoOrder)}
          items={[
            {
              value: PhotoOrder.NEWEST_FIRST,
              label: t('photo_order.newest_first', 'Date taken, newest first'),
            },
            {
              value: PhotoOrder.OLDEST_FIRST,
              label: t('photo_order.oldest_first', 'Date taken, oldest first'),
            },
            {
              value: PhotoOrder.RANDOM,
              label: t('photo_order.random', 'Random'),
            },
          ]}
        />
        {order === PhotoOrder.RANDOM && (
          <Button onClick={reshuffle}>
            🔀 {t('photo_order.reshuffle', 'Shuffle again')}
          </Button>
        )}
      </div>
    </fieldset>
  )
}

export default PhotoOrderControl
