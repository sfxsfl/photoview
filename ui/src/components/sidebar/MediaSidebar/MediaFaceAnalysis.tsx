import React, { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { gql, useApolloClient, useMutation } from '@apollo/client'
import { Button } from '../../../primitives/form/Input'
import { FaceAnalysisState } from '../../../__generated__/globalTypes'
import { MediaSidebarMedia, SIDEBAR_MEDIA_QUERY } from './MediaSidebar'
import {
  analyzeMediaFaces,
  analyzeMediaFacesVariables,
} from './__generated__/analyzeMediaFaces'

export const ANALYZE_MEDIA_FACES_MUTATION = gql`
  mutation analyzeMediaFaces($mediaID: ID!) {
    analyzeMediaFaces(mediaID: $mediaID) {
      state
      faces
      error
      analyzedAt
      paused
      serviceOnline
    }
  }
`

// how often the photo is looked at again while the face service is at it
export const POLL_MS = 5000
const MAX_POLLS = 60

type MediaFaceAnalysisProps = {
  media: MediaSidebarMedia
  faceCount: number
}

// MediaFaceAnalysis tells how far face recognition got with the photo, and
// lets the faces be found again, before all other photos.
const MediaFaceAnalysis = ({ media, faceCount }: MediaFaceAnalysisProps) => {
  const { t, i18n } = useTranslation()
  const client = useApolloClient()
  const analysis = media.faceAnalysis
  const polls = useRef(0)

  const [analyze, { loading }] = useMutation<
    analyzeMediaFaces,
    analyzeMediaFacesVariables
  >(ANALYZE_MEDIA_FACES_MUTATION, {
    variables: { mediaID: media.id },
    onCompleted: () => {
      polls.current = 0
      client.refetchQueries({ include: [SIDEBAR_MEDIA_QUERY] })
    },
  })

  const pending = analysis?.state == FaceAnalysisState.PENDING

  // the result shows up by itself once the face service sent it
  useEffect(() => {
    if (!pending || analysis?.paused) return
    const timer = setInterval(() => {
      polls.current++
      if (polls.current > MAX_POLLS) {
        clearInterval(timer)
        return
      }
      client.refetchQueries({ include: [SIDEBAR_MEDIA_QUERY] })
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [pending, analysis?.paused, media.id])

  if (!analysis) return null

  // the built-in model searches a photo only while no face was found on it
  if (analysis.state == FaceAnalysisState.BUILT_IN) {
    if (faceCount > 0) return null
    return (
      <div className="px-4 mt-3" data-testid="face-analysis">
        <Button className="px-3" disabled={loading} onClick={() => analyze()}>
          {t('sidebar.people.analysis.detect', 'Detect faces')}
        </Button>
      </div>
    )
  }

  let status: string
  switch (analysis.state) {
    case FaceAnalysisState.PENDING:
      if (analysis.paused) {
        status = t(
          'sidebar.people.analysis.paused',
          'Waiting for face recognition: it is paused in the settings.'
        )
      } else if (!analysis.serviceOnline) {
        status = t(
          'sidebar.people.analysis.offline',
          'Waiting for face recognition: the face service has not been in touch for a while.'
        )
      } else {
        status = t(
          'sidebar.people.analysis.pending',
          'Face recognition is analyzing the photo…'
        )
      }
      break
    case FaceAnalysisState.FAILED:
      status = t(
        'sidebar.people.analysis.failed',
        'Face recognition could not read the photo: {{error}}',
        { error: analysis.error ?? '' }
      )
      break
    default:
      status = t(
        'sidebar.people.analysis.done',
        'Face recognition found {{count}} faces ({{date}}).',
        {
          count: analysis.faces,
          date: analysis.analyzedAt
            ? new Date(analysis.analyzedAt).toLocaleString(i18n.language, {
                dateStyle: 'short',
                timeStyle: 'short',
              })
            : '',
        }
      )
  }

  return (
    <div
      className="px-4 mt-3 flex flex-wrap items-center gap-2"
      data-testid="face-analysis"
    >
      <p className="text-sm text-gray-600 dark:text-gray-400 w-full">
        {status}
      </p>
      {!pending && (
        <Button className="px-3" disabled={loading} onClick={() => analyze()}>
          {analysis.state == FaceAnalysisState.FAILED
            ? t('sidebar.people.analysis.retry', 'Try again')
            : t('sidebar.people.analysis.again', 'Detect faces again')}
        </Button>
      )}
    </div>
  )
}

export default MediaFaceAnalysis
