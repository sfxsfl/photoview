import React, { useState } from 'react'
import { gql, useMutation, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'
import Layout from '../../../components/layout/Layout'
import { Button } from '../../../primitives/form/Input'
import FaceCircleImage from '../FaceCircleImage'
import {
  CONFIRM_IMAGE_FACES_MUTATION,
  UNASSIGN_IMAGE_FACES_MUTATION,
} from '../SingleFaceGroup/faceActions'
import {
  confirmImageFaces,
  confirmImageFacesVariables,
} from '../SingleFaceGroup/__generated__/confirmImageFaces'
import {
  unassignImageFaces,
  unassignImageFacesVariables,
} from '../SingleFaceGroup/__generated__/unassignImageFaces'
import { faceReview, faceReviewVariables } from './__generated__/faceReview'

export const FACE_REVIEW_QUERY = gql`
  query faceReview($id: ID!, $limit: Int) {
    faceGroup(id: $id) {
      id
      label
      learnedModel {
        positives
        negatives
        trainedAt
      }
      review(limit: $limit) {
        confirmed
        unconfirmed
        faces {
          doubt
          imageFace {
            id
            rectangle {
              minX
              maxX
              minY
              maxY
            }
            media {
              id
              title
              thumbnail {
                url
                width
                height
              }
            }
          }
        }
      }
    }
  }
`

// how many faces are checked at once
export const REVIEW_BATCH = 40

/**
 * Check the faces face recognition gave a person, the least like the person
 * first: mark the wrong ones, the others are confirmed. The person is then
 * recognized by the confirmed faces, and the wrong ones are not given them
 * again.
 */
export const FaceReviewPage = () => {
  const { t } = useTranslation()
  const { person = '' } = useParams()
  const [wrong, setWrong] = useState<Set<string>>(new Set())
  const [status, setStatus] = useState<string | null>(null)

  const { data, loading, refetch } = useQuery<faceReview, faceReviewVariables>(
    FACE_REVIEW_QUERY,
    {
      variables: { id: person, limit: REVIEW_BATCH },
      fetchPolicy: 'network-only',
    }
  )

  const [confirm, { loading: confirming }] = useMutation<
    confirmImageFaces,
    confirmImageFacesVariables
  >(CONFIRM_IMAGE_FACES_MUTATION)
  const [unassign, { loading: unassigning }] = useMutation<
    unassignImageFaces,
    unassignImageFacesVariables
  >(UNASSIGN_IMAGE_FACES_MUTATION)

  const group = data?.faceGroup
  const review = group?.review
  const faces = review?.faces ?? []
  const name =
    group?.label ??
    t('people_page.face_group.unlabeled_person', 'Unlabeled person')
  const busy = confirming || unassigning

  const toggle = (id: string) =>
    setWrong(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const submit = async () => {
    const wrongIDs = faces.map(f => f.imageFace.id).filter(id => wrong.has(id))
    const rightIDs = faces.map(f => f.imageFace.id).filter(id => !wrong.has(id))
    setStatus(null)
    try {
      if (wrongIDs.length > 0)
        await unassign({ variables: { imageFaceIDs: wrongIDs } })
      if (rightIDs.length > 0)
        await confirm({ variables: { imageFaceIDs: rightIDs } })
      setStatus(
        t(
          'people_page.review.done',
          '{{right}} confirmed, {{wrong}} taken away from {{name}}',
          { right: rightIDs.length, wrong: wrongIDs.length, name }
        )
      )
      setWrong(new Set())
      await refetch()
      window.scrollTo({ top: 0 })
    } catch {
      // the error link shows the error
    }
  }

  return (
    <Layout title={t('people_page.review.title', 'Check {{name}}', { name })}>
      <div className="mb-4">
        <Link
          to={`/people/${person}`}
          className="text-sm text-gray-600 dark:text-gray-400 hover:underline"
        >
          ← {name}
        </Link>
        <h1 className="text-2xl mt-1">
          {t('people_page.review.heading', 'Is this {{name}}?', { name })}
        </h1>
        <p className="text-sm text-gray-600 dark:text-gray-400 mt-1 max-w-3xl">
          {t(
            'people_page.review.description',
            'These are the faces face recognition gave {{name}} that look the least like {{name}}. Click the ones that are not {{name}}; the others are confirmed. {{name}} is then recognized by the confirmed faces.',
            { name }
          )}
        </p>
        {review && (
          <p className="text-sm mt-2" data-testid="review-progress">
            {t(
              'people_page.review.progress',
              '{{confirmed}} confirmed, {{unconfirmed}} still to check',
              {
                confirmed: review.confirmed,
                unconfirmed: review.unconfirmed,
              }
            )}
          </p>
        )}
        {review && (
          <p
            className="text-sm mt-1 text-gray-600 dark:text-gray-400"
            data-testid="review-learned"
          >
            {group?.learnedModel
              ? t(
                  'people_page.review.learned',
                  'Learned recognition: learned from {{positives}} confirmed faces and {{negatives}} counter-examples, {{time}}',
                  {
                    positives: group.learnedModel.positives,
                    negatives: group.learnedModel.negatives,
                    time: new Date(
                      group.learnedModel.trainedAt
                    ).toLocaleTimeString(),
                  }
                )
              : t(
                  'people_page.review.not_learned',
                  'No learned recognition yet: it needs at least 5 confirmed faces and 5 counter-examples, e.g. faces marked as not {{name}} or confirmed faces of other people. It is learned again about 5 minutes after changes.',
                  { name }
                )}
          </p>
        )}
        {status && (
          <p className="text-sm mt-2 text-green-700 dark:text-green-400">
            {status}
          </p>
        )}
      </div>

      {!loading && faces.length == 0 && (
        <p data-testid="review-empty">
          {t(
            'people_page.review.empty',
            'Nothing left to check: all faces of {{name}} are confirmed.',
            { name }
          )}
        </p>
      )}

      <ul className="grid gap-4 grid-cols-[repeat(auto-fill,minmax(130px,1fr))]">
        {faces.map(f => {
          const isWrong = wrong.has(f.imageFace.id)
          return (
            <li key={f.imageFace.id}>
              <button
                type="button"
                onClick={() => toggle(f.imageFace.id)}
                aria-pressed={isWrong}
                title={f.imageFace.media.title}
                data-testid="review-face"
                className="relative flex flex-col items-center w-full"
              >
                <div
                  className={`rounded-full p-1 ${
                    isWrong ? 'bg-red-600' : 'bg-transparent'
                  }`}
                >
                  <FaceCircleImage
                    imageFace={f.imageFace}
                    selectable={true}
                    size="120px"
                  />
                </div>
                {isWrong && (
                  <span className="absolute top-1 right-3 bg-red-600 text-white rounded-full w-7 h-7 flex items-center justify-center text-lg">
                    ✕
                  </span>
                )}
                <span
                  className={`text-xs mt-1 ${
                    isWrong ? 'text-red-600 font-semibold' : 'text-gray-500'
                  }`}
                >
                  {isWrong
                    ? t('people_page.review.not', 'Not {{name}}', { name })
                    : name}
                </span>
              </button>
            </li>
          )
        })}
      </ul>

      {faces.length > 0 && (
        <div className="sticky bottom-0 py-3 mt-4 bg-white dark:bg-dark-bg flex flex-wrap items-center gap-3 border-t border-gray-200 dark:border-dark-border">
          <Button
            variant="positive"
            disabled={busy}
            onClick={submit}
            data-testid="review-submit"
          >
            {wrong.size > 0
              ? t(
                  'people_page.review.submit_mixed',
                  '{{wrong}} are not {{name}}, confirm the other {{right}}',
                  { wrong: wrong.size, right: faces.length - wrong.size, name }
                )
              : t(
                  'people_page.review.submit_all',
                  'All {{count}} are {{name}}',
                  { count: faces.length, name }
                )}
          </Button>
          <span className="text-sm text-gray-500">
            {t(
              'people_page.review.hint',
              'Click a face to mark it as wrong; click again to undo.'
            )}
          </span>
        </div>
      )}
    </Layout>
  )
}

export default FaceReviewPage
