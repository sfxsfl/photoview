import React, { useEffect, useState } from 'react'
import { useMutation, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'
import Layout from '../../../components/layout/Layout'
import { ProtectedImage } from '../../../components/photoGallery/ProtectedMedia'
import Modal from '../../../primitives/Modal'
import { Button } from '../../../primitives/form/Input'
import OwnerGroupBadge from '../OwnerGroupBadge'
import {
  PUBLISH_PERSON_MEDIA_MUTATION,
  PUBLISH_PLAN_QUERY,
} from '../personPublishQueries'
import {
  personPublishPlan,
  personPublishPlanVariables,
} from '../__generated__/personPublishPlan'
import {
  publishPersonMedia,
  publishPersonMediaVariables,
} from '../__generated__/publishPersonMedia'

/**
 * Shares the photos of a person of the user's own photos with the group of
 * another person: all photos that show the person are marked, the user
 * unmarks those to keep private, and the rest move into the group's Public
 * folder.
 */
const PublishPersonPage = () => {
  const { t } = useTranslation()
  const { person = '', target = '' } = useParams()
  const { data, error, loading, refetch } = useQuery<
    personPublishPlan,
    personPublishPlanVariables
  >(PUBLISH_PLAN_QUERY, {
    variables: { person, target },
    fetchPolicy: 'network-only',
  })
  const [publish, { loading: publishing }] = useMutation<
    publishPersonMedia,
    publishPersonMediaVariables
  >(PUBLISH_PERSON_MEDIA_MUTATION)

  const media = data?.personPublishPlan.media ?? []
  const [unmarked, setUnmarked] = useState<Set<string>>(new Set())
  const [confirm, setConfirm] = useState(false)
  const [result, setResult] = useState<{
    moved: number
    failed: string[]
  } | null>(null)
  const [publishError, setPublishError] = useState<string | null>(null)

  useEffect(() => setUnmarked(new Set()), [person, target])

  const marked = media.filter(m => !unmarked.has(m.id))
  const plan = data?.personPublishPlan
  const groupName = plan?.groupName ?? ''
  const folder = plan?.folder ?? ''
  const unnamed = t('people_page.face_group.unlabeled', 'Unlabeled')
  const name = data?.source.label ?? unnamed

  const toggle = (id: string) =>
    setUnmarked(old => {
      const next = new Set(old)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const run = async () => {
    setConfirm(false)
    setPublishError(null)
    try {
      const res = await publish({
        variables: { person, target, mediaIds: marked.map(m => m.id) },
        update: cache => {
          ;[
            'myMedia',
            'myAlbums',
            'myTimeline',
            'myFaceGroups',
            'faceGroup',
            'album',
          ].forEach(fieldName => cache.evict({ id: 'ROOT_QUERY', fieldName }))
          cache.gc()
        },
      })
      const r = res.data?.publishPersonMedia
      if (r) setResult({ moved: r.moved, failed: r.failed })
      setUnmarked(new Set())
      refetch()
    } catch (e) {
      setPublishError((e as Error).message)
    }
  }

  return (
    <Layout title={t('people_page.publish.title', 'Share photos')}>
      <h1 className="text-2xl mb-2">
        {t('people_page.publish.heading', 'Share photos of {{name}}', {
          name,
        })}
        {data?.target.ownerGroupName && (
          <OwnerGroupBadge name={data.target.ownerGroupName} />
        )}
      </h1>
      {error && (
        <p className="text-red-600 mb-4" data-testid="publish-error">
          {error.message}
        </p>
      )}
      {result && (
        <div
          role="status"
          data-testid="publish-result"
          className="mb-4 px-3 py-2 rounded bg-blue-50 text-blue-900 dark:bg-blue-900 dark:text-blue-100"
        >
          {t(
            'people_page.publish.done',
            '{{count}} photos moved to {{folder}}: all members of {{group}} see them now.',
            { count: result.moved, folder, group: groupName }
          )}{' '}
          <Link className="underline" to={`/people/${target}`}>
            {t('people_page.publish.to_person', 'Show {{name}}', {
              name: data?.target.label ?? unnamed,
            })}
          </Link>
          {result.failed.length > 0 && (
            <span className="block text-red-700 dark:text-red-300">
              {result.failed.join(', ')}
            </span>
          )}
        </div>
      )}
      {publishError && <p className="text-red-600 mb-4">{publishError}</p>}
      {plan && (
        <>
          <p className="mb-4 max-w-3xl">
            {t(
              'people_page.publish.description',
              'These photos show {{name}}. The marked ones move to {{folder}}, where all members of {{group}} see them. They stay yours: only you can take them back, they then move back to where they came from. Unmark the photos that should stay private; everything else in your folders stays where it is.',
              { name, folder, group: groupName }
            )}
          </p>
          <div className="flex flex-wrap items-center gap-2 mb-4 sticky top-0 z-10 py-2 bg-white dark:bg-dark-bg">
            <span className="font-semibold mr-2" data-testid="publish-count">
              {t(
                'people_page.publish.count',
                '{{count}} of {{total}} photos marked',
                { count: marked.length, total: media.length }
              )}
            </span>
            <Button onClick={() => setUnmarked(new Set())}>
              {t('people_page.publish.mark_all', 'Mark all')}
            </Button>
            <Button onClick={() => setUnmarked(new Set(media.map(m => m.id)))}>
              {t('people_page.publish.mark_none', 'Unmark all')}
            </Button>
            <Button
              variant="positive"
              data-testid="publish-submit"
              disabled={marked.length === 0 || publishing}
              onClick={() => setConfirm(true)}
            >
              {t('people_page.publish.submit', 'Share {{count}} photos', {
                count: marked.length,
              })}
            </Button>
          </div>
          {!loading && media.length === 0 && (
            <p className="text-gray-500" data-testid="publish-empty">
              {t(
                'people_page.publish.empty',
                'No photos left to share: none of your own photos shows {{name}}.',
                { name }
              )}
            </p>
          )}
          <div className="flex flex-wrap gap-2" data-testid="publish-media">
            {media.map(m => {
              const isMarked = !unmarked.has(m.id)
              return (
                <button
                  key={m.id}
                  type="button"
                  role="checkbox"
                  aria-checked={isMarked}
                  aria-label={m.title}
                  title={m.title}
                  onClick={() => toggle(m.id)}
                  className={`relative w-[150px] h-[150px] rounded overflow-hidden ${
                    isMarked
                      ? 'ring-4 ring-blue-500'
                      : 'opacity-50 ring-1 ring-gray-300'
                  }`}
                >
                  <ProtectedImage
                    src={m.thumbnail?.url}
                    lazyLoading
                    className="w-full h-full object-cover"
                  />
                  <span
                    className={`absolute top-1 left-1 w-6 h-6 rounded-full border-2 border-white flex items-center justify-center text-white text-sm ${
                      isMarked ? 'bg-blue-600' : 'bg-black/40'
                    }`}
                  >
                    {isMarked ? '✓' : ''}
                  </span>
                </button>
              )
            })}
          </div>
        </>
      )}
      <Modal
        open={confirm}
        onClose={() => setConfirm(false)}
        title={t('people_page.publish.confirm_title', 'Share photos?')}
        description={
          <span className="block max-w-[460px]">
            {t(
              'people_page.publish.confirm',
              '{{count}} photos move to {{folder}} and are then visible to all members of {{group}}.',
              { count: marked.length, folder, group: groupName }
            )}
          </span>
        }
        actions={[
          {
            key: 'cancel',
            label: t('general.action.cancel', 'Cancel'),
            onClick: () => setConfirm(false),
          },
          {
            key: 'publish',
            label: t('people_page.publish.submit', 'Share {{count}} photos', {
              count: marked.length,
            }),
            variant: 'positive',
            onClick: run,
          },
        ]}
      />
    </Layout>
  )
}

export default PublishPersonPage
