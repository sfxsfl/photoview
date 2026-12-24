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
import useScrollPagination from '../../hooks/useScrollPagination'
import { isNil } from '../../helpers/utils'
import Modal from '../../primitives/Modal'
import { Button } from '../../primitives/form/Input'
import PersonViewEditor from './PersonViewEditor'
import {
  DELETE_PERSON_VIEW_MUTATION,
  PERSON_VIEWS_QUERY,
  PERSON_VIEW_QUERY,
} from './personViewQueries'
import { personView, personViewVariables } from './__generated__/personView'
import {
  deletePersonView,
  deletePersonViewVariables,
} from './__generated__/deletePersonView'

type Person = { id: string; label: string | null }

/** The people of a view, as links to their pages. */
const PersonLinks = ({ persons }: { persons: Person[] }) => {
  const { t } = useTranslation()
  return (
    <>
      {persons.map((person, i) => (
        <React.Fragment key={person.id}>
          {i > 0 && ', '}
          <Link className="underline" to={`/people/${person.id}`}>
            {person.label ?? t('people_page.face_group.unlabeled', 'Unlabeled')}
          </Link>
        </React.Fragment>
      ))}
    </>
  )
}

const PersonViewPhotos = ({ viewID }: { viewID: string }) => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { order, seed, setOrder, year, setYear, reshuffle } =
    usePhotoOrderParams()
  const [editorOpen, setEditorOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)

  const { data, error, loading, fetchMore } = useQuery<
    personView,
    personViewVariables
  >(PERSON_VIEW_QUERY, {
    variables: { id: viewID, limit: 200, offset: 0, order, seed, year },
  })

  const [deleteView] = useMutation<deletePersonView, deletePersonViewVariables>(
    DELETE_PERSON_VIEW_MUTATION,
    { refetchQueries: [{ query: PERSON_VIEWS_QUERY }] }
  )

  const [mediaState, dispatchMedia] = useReducer(mediaGalleryReducer, {
    presenting: false,
    activeIndex: -1,
    media: [],
  })

  const { containerElem, finished: finishedLoadingMore } =
    useScrollPagination<personView>({
      loading,
      fetchMore,
      data,
      getItems: data => data.personView.media,
    })

  useEffect(() => {
    dispatchMedia({
      type: 'replaceMedia',
      media: data?.personView.media ?? [],
    })
  }, [data])

  if (error) {
    return <div>{error.message}</div>
  }

  const view = data?.personView

  return (
    <div ref={containerElem}>
      {/* stays below the header while scrolling through the photos */}
      <div
        data-testid="person-view-title"
        className="sticky top-[60px] z-[9] -mx-3 px-3 lg:-mx-2 lg:px-2 pt-4 pb-3 mb-3 bg-white dark:bg-dark-bg"
      >
        <h1 className="text-2xl font-semibold">{view?.name}</h1>
        {view && (
          <p className="text-sm text-gray-600 dark:text-gray-400 mb-2">
            {t('person_view.page.with', 'With')}:{' '}
            <PersonLinks persons={view.includePersons} />
            {view.excludePersons.length > 0 && (
              <>
                {' · '}
                {t('person_view.page.without', 'Without')}:{' '}
                <PersonLinks persons={view.excludePersons} />
              </>
            )}
          </p>
        )}
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <ul className="flex gap-2 flex-wrap">
            <li>
              <Button
                className="px-3"
                disabled={!view}
                onClick={() => setEditorOpen(true)}
              >
                {t('person_view.page.edit', 'Change')}
              </Button>
            </li>
            <li>
              <Button
                className="px-3"
                variant="negative"
                disabled={!view}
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
              years={view?.years ?? []}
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
      </div>
      <MediaGallery
        loading={loading}
        dispatchMedia={dispatchMedia}
        mediaState={mediaState}
      />
      {view && !loading && view.media.length === 0 && (
        <p className="text-gray-600 dark:text-gray-400">
          {t('person_view.page.empty', 'No photos match this view.')}
        </p>
      )}
      <PaginateLoader
        active={!finishedLoadingMore && !loading}
        text={t('general.loading.paginate.media', 'Loading more media')}
      />
      <PersonViewEditor
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        view={view}
      />
      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={t('person_view.delete.title', 'Delete view')}
        description={t(
          'person_view.delete.description',
          'Delete the view "{{name}}"? The photos and people stay as they are.',
          { name: view?.name }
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
              await deleteView({ variables: { id: viewID } })
              navigate('/people')
            },
          },
        ]}
      />
    </div>
  )
}

/** The photos of one of the user's views of people. */
const PersonViewPage = () => {
  const { t } = useTranslation()
  const { id } = useParams()
  if (isNil(id)) throw new Error('Expected `id` parameter to be defined')

  return (
    <Layout title={t('title.people', 'People')}>
      <PersonViewPhotos viewID={id} />
    </Layout>
  )
}

export default PersonViewPage
