import React, { useEffect, useReducer, useState } from 'react'
import { useMutation, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router-dom'
import Layout from '../../components/layout/Layout'
import PaginateLoader from '../../components/PaginateLoader'
import MediaGallery from '../../components/photoGallery/MediaGallery'
import {
  mediaGalleryReducer,
  openPresentModeAction,
} from '../../components/photoGallery/mediaGalleryReducer'
import PhotoOrderControl from '../../components/photoGallery/PhotoOrderControl'
import usePhotoOrderParams from '../../components/photoGallery/usePhotoOrderParams'
import YearFilter from '../../components/photoGallery/YearFilter'
import SlideshowButton from '../../components/photoGallery/SlideshowButton'
import { useRegisterPageMediaActions } from '../../components/photoGallery/mediaSelection/pageMediaActions'
import { useMediaSelection } from '../../components/photoGallery/mediaSelection/MediaSelectionContext'
import useScrollPagination from '../../hooks/useScrollPagination'
import { isNil } from '../../helpers/utils'
import Modal from '../../primitives/Modal'
import { Button } from '../../primitives/form/Input'
import OwnerGroupBadge from '../PeoplePage/OwnerGroupBadge'
import PersonCollectionEditor from './PersonCollectionEditor'
import {
  DELETE_PERSON_COLLECTION_MUTATION,
  PERSON_COLLECTION_QUERY,
  PERSON_COLLECTION_REFETCH,
  REMOVE_FROM_PERSON_COLLECTION_MUTATION,
} from './personCollectionQueries'
import {
  personCollection,
  personCollectionVariables,
} from './__generated__/personCollection'
import {
  deletePersonCollection,
  deletePersonCollectionVariables,
} from './__generated__/deletePersonCollection'
import {
  removeFromPersonCollection,
  removeFromPersonCollectionVariables,
} from './__generated__/removeFromPersonCollection'

const PersonCollectionPhotos = ({ collectionID }: { collectionID: string }) => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { order, seed, setOrder, year, setYear, reshuffle } =
    usePhotoOrderParams()
  const [editorOpen, setEditorOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const selection = useMediaSelection()

  const { data, error, loading, fetchMore } = useQuery<
    personCollection,
    personCollectionVariables
  >(PERSON_COLLECTION_QUERY, {
    variables: { id: collectionID, limit: 200, offset: 0, order, seed, year },
  })

  const [deleteCollection] = useMutation<
    deletePersonCollection,
    deletePersonCollectionVariables
  >(DELETE_PERSON_COLLECTION_MUTATION, {
    refetchQueries: ['personCollections'],
  })

  const [removeMedia] = useMutation<
    removeFromPersonCollection,
    removeFromPersonCollectionVariables
  >(REMOVE_FROM_PERSON_COLLECTION_MUTATION, {
    refetchQueries: PERSON_COLLECTION_REFETCH,
  })

  const [mediaState, dispatchMedia] = useReducer(mediaGalleryReducer, {
    presenting: false,
    activeIndex: -1,
    media: [],
  })

  const { containerElem, finished: finishedLoadingMore } =
    useScrollPagination<personCollection>({
      loading,
      fetchMore,
      data,
      getItems: data => data.personCollection.media,
    })

  useEffect(() => {
    dispatchMedia({
      type: 'replaceMedia',
      media: data?.personCollection.media ?? [],
    })
  }, [data])

  const collection = data?.personCollection
  const added = new Set(collection?.addedMediaIds ?? [])

  // photos added by hand leave the group; those of its people stay while
  // the person is in it
  useRegisterPageMediaActions(
    t('person_collection.page.group', 'Group of people'),
    collection
      ? [
          {
            key: 'remove-from-collection',
            label: t(
              'person_collection.page.remove_photos',
              'Remove from group'
            ),
            variant: 'negative' as const,
            run: (mediaIDs: string[], fromSelection: boolean) => {
              const removable = mediaIDs.filter(id => added.has(id))
              const kept = mediaIDs.length - removable.length
              setStatus(null)
              if (removable.length === 0) {
                setStatus(
                  t(
                    'person_collection.page.not_added',
                    'These photos show a person of the group: they stay as long as the person is in the group.'
                  )
                )
                return
              }
              removeMedia({
                variables: {
                  id: collection.id,
                  personIds: [],
                  mediaIds: removable,
                },
              })
                .then(() => {
                  if (fromSelection) selection?.clear()
                  setStatus(
                    kept > 0
                      ? t(
                          'person_collection.page.removed_some',
                          '{{count}} photos removed from the group; {{kept}} show a person of the group and stay.',
                          { count: removable.length, kept }
                        )
                      : t(
                          'person_collection.page.removed',
                          '{{count}} photos removed from the group.',
                          { count: removable.length }
                        )
                  )
                })
                .catch(() => {
                  // the error link shows the error
                })
            },
          },
        ]
      : []
  )

  if (error) {
    return <div>{error.message}</div>
  }

  const unlabeled = t('people_page.face_group.unlabeled', 'Unlabeled')

  return (
    <div ref={containerElem}>
      {/* stays below the header while scrolling through the photos */}
      <div
        data-testid="person-collection-title"
        className="sticky top-[60px] z-[9] -mx-3 px-3 lg:-mx-2 lg:px-2 pt-4 pb-3 mb-3 bg-white dark:bg-dark-bg"
      >
        <h1 className="text-2xl font-semibold">
          {collection?.name}
          {collection?.ownerGroupName && (
            <OwnerGroupBadge name={collection.ownerGroupName} />
          )}
        </h1>
        {collection && (
          <p className="text-sm text-gray-600 dark:text-gray-400 mb-2">
            {collection.persons.length > 0 ? (
              <>
                {t('person_collection.page.people', 'People')}:{' '}
                {collection.persons.map((person, i) => (
                  <React.Fragment key={person.id}>
                    {i > 0 && ', '}
                    <Link className="underline" to={`/people/${person.id}`}>
                      {person.label ?? unlabeled}
                    </Link>
                  </React.Fragment>
                ))}
                {' · '}
              </>
            ) : null}
            {t(
              'person_collection.page.added_count',
              '{{count}} photos added by hand',
              { count: collection.addedMediaIds.length }
            )}
            {' · '}
            {t(
              'person_collection.page.how_to_add',
              'Add photos in the photo info or with the marked photos.'
            )}
          </p>
        )}
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <ul className="flex gap-2 flex-wrap">
            <li>
              <Button
                className="px-3"
                disabled={!collection}
                onClick={() => setEditorOpen(true)}
              >
                {t('person_view.page.edit', 'Change')}
              </Button>
            </li>
            <li>
              <Button
                className="px-3"
                variant="negative"
                disabled={!collection}
                onClick={() => setDeleteOpen(true)}
              >
                {t('general.action.delete', 'Delete')}
              </Button>
            </li>
          </ul>
          <div className="flex gap-2 items-center">
            <SlideshowButton
              disabled={!mediaState.media.length}
              onClick={() =>
                openPresentModeAction({
                  dispatchMedia,
                  activeIndex: 0,
                  slideshow: true,
                })
              }
            />
            <YearFilter
              years={collection?.years ?? []}
              year={year}
              setYear={setYear}
            />
            <PhotoOrderControl
              order={order}
              setOrder={setOrder}
              reshuffle={reshuffle}
              showLabel={false}
            />
          </div>
        </div>
        {status && (
          <p className="text-sm mt-2" role="status">
            {status}
          </p>
        )}
      </div>
      <MediaGallery
        loading={loading}
        dispatchMedia={dispatchMedia}
        mediaState={mediaState}
      />
      {collection && !loading && collection.media.length === 0 && (
        <p className="text-gray-600 dark:text-gray-400">
          {t('person_collection.page.empty', 'This group has no photos yet.')}
        </p>
      )}
      <PaginateLoader
        active={!finishedLoadingMore && !loading}
        text={t('general.loading.paginate.media', 'Loading more media')}
      />
      <PersonCollectionEditor
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        collection={collection}
      />
      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={t('person_collection.delete.title', 'Delete group of people')}
        description={t(
          'person_collection.delete.description',
          'Delete the group "{{name}}"? Its people and photos stay as they are.',
          { name: collection?.name }
        )}
        actions={[
          {
            key: 'cancel',
            label: t('general.action.cancel', 'Cancel'),
            onClick: () => setDeleteOpen(false),
          },
          {
            key: 'delete',
            label: t('general.action.delete', 'Delete'),
            variant: 'negative',
            onClick: async () => {
              setDeleteOpen(false)
              await deleteCollection({ variables: { id: collectionID } })
              navigate('/people')
            },
          },
        ]}
      />
    </div>
  )
}

/** The photos of a group of people. */
const PersonCollectionPage = () => {
  const { t } = useTranslation()
  const { id } = useParams()
  if (isNil(id)) throw new Error('Expected `id` parameter to be defined')

  return (
    <Layout title={t('title.people', 'People')}>
      <PersonCollectionPhotos collectionID={id} />
    </Layout>
  )
}

export default PersonCollectionPage
