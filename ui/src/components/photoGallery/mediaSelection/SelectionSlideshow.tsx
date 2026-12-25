import React, { useEffect, useMemo, useReducer } from 'react'
import { useApolloClient } from '@apollo/client'
import PresentView from '../presentView/PresentView'
import { mediaGalleryReducer } from '../mediaGalleryReducer'
import { MEDIA_GALLERY_FRAGMENT } from '../MediaGallery'
import { MediaGalleryFields } from '../__generated__/MediaGalleryFields'

type SelectionSlideshowProps = {
  mediaIDs: string[]
  onClose(): void
}

/** Plays a slideshow of only the marked photos, in the order they are shown */
const SelectionSlideshow = ({ mediaIDs, onClose }: SelectionSlideshowProps) => {
  const client = useApolloClient()

  const media = useMemo(
    () =>
      mediaIDs
        .map(id =>
          // a page may not have loaded every field of the fragment
          client.cache.readFragment<MediaGalleryFields>({
            id: client.cache.identify({ __typename: 'Media', id }),
            fragment: MEDIA_GALLERY_FRAGMENT,
            returnPartialData: true,
          })
        )
        .filter((m): m is MediaGalleryFields => !!m?.id),
    []
  )

  const [state, dispatch] = useReducer(mediaGalleryReducer, {
    presenting: media.length > 0,
    slideshow: true,
    activeIndex: 0,
    media,
  })

  useEffect(() => {
    if (!state.presenting) onClose()
  }, [state.presenting])

  if (!state.presenting) return null

  return (
    <PresentView
      activeMedia={state.media[state.activeIndex]}
      dispatchMedia={dispatch}
      slideshow
      disableSaveCloseInHistory
    />
  )
}

export default SelectionSlideshow
