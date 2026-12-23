import React from 'react'
import { gql, useMutation, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import { Button } from '../../primitives/form/Input'
import { InputLabelDescription, SectionTitle } from './SettingsPage'
import { faceRebuildStatus } from './__generated__/faceRebuildStatus'
import { rebuildFaceRecognition } from './__generated__/rebuildFaceRecognition'

const STATUS_FIELDS = `
  running
  done
  total
  kept
  assigned
  newPersons
  outliers
  failed
  error
  startedAt
  finishedAt
`

export const FACE_REBUILD_STATUS_QUERY = gql`
  query faceRebuildStatus {
    faceRebuildStatus {
      ${STATUS_FIELDS}
    }
  }
`

export const REBUILD_FACE_RECOGNITION_MUTATION = gql`
  mutation rebuildFaceRecognition {
    rebuildFaceRecognition {
      ${STATUS_FIELDS}
    }
  }
`

/** Admin setting: search all photos for faces again and sort them anew */
const FaceRecognitionRebuild = () => {
  const { t } = useTranslation()

  const { data, startPolling, stopPolling } = useQuery<faceRebuildStatus>(
    FACE_REBUILD_STATUS_QUERY
  )
  const status = data?.faceRebuildStatus
  const running = status?.running ?? false

  React.useEffect(() => {
    if (running) startPolling(5000)
    else stopPolling()
    return () => stopPolling()
  }, [running])

  const [rebuild, { loading, error }] = useMutation<rebuildFaceRecognition>(
    REBUILD_FACE_RECOGNITION_MUTATION,
    { refetchQueries: [FACE_REBUILD_STATUS_QUERY] }
  )

  const start = () => {
    if (
      !window.confirm(
        t(
          'settings.face_rebuild.confirm',
          'Search all photos for faces again? This takes hours. Persons with a name keep their faces, unless a face does not look like the person. Please do not change people until it is finished.'
        )
      )
    )
      return
    rebuild().catch(() => {
      // shown below
    })
  }

  const percent =
    status && status.total > 0
      ? Math.floor((status.done / status.total) * 100)
      : 0

  return (
    <div>
      <SectionTitle>
        {t('settings.face_rebuild.title', 'Face recognition')}
      </SectionTitle>
      <InputLabelDescription>
        {t(
          'settings.face_rebuild.description',
          'Searches all photos for faces again, on larger images and with stricter rules, and sorts them into persons anew. Persons with a name keep their faces; faces that do not look like the person, and faces that match no one clearly, become unnamed persons to check.'
        )}
      </InputLabelDescription>
      <Button
        onClick={start}
        disabled={running || loading}
        data-testid="face-rebuild-start"
      >
        {t('settings.face_rebuild.start', 'Rebuild face recognition')}
      </Button>
      {error && (
        <p role="alert" className="mt-2 text-red-700 dark:text-red-400">
          {error.message}
        </p>
      )}
      {status && running && (
        <div className="mt-3" data-testid="face-rebuild-progress">
          <div className="h-2 w-full max-w-md rounded bg-gray-200 dark:bg-dark-input-bg">
            <div
              className="h-2 rounded bg-blue-500"
              style={{ width: `${percent}%` }}
            />
          </div>
          <p className="text-sm mt-1">
            {t(
              'settings.face_rebuild.progress',
              '{{done}} of {{total}} photos searched ({{percent}} %)',
              { done: status.done, total: status.total, percent }
            )}
          </p>
        </div>
      )}
      {status && !running && status.finishedAt && (
        <p
          role="status"
          className="text-sm mt-3"
          data-testid="face-rebuild-result"
        >
          {status.error
            ? t('settings.face_rebuild.failed', 'Failed: {{error}}', {
                error: status.error,
              })
            : t(
                'settings.face_rebuild.result',
                'Done: {{done}} photos searched. {{kept}} faces stayed with their person, {{assigned}} were recognized, {{outliers}} were taken from a person, {{newPersons}} unnamed persons are new. {{failed}} photos could not be searched and kept their faces.',
                {
                  done: status.done,
                  kept: status.kept,
                  assigned: status.assigned,
                  outliers: status.outliers,
                  newPersons: status.newPersons,
                  failed: status.failed,
                }
              )}
        </p>
      )}
    </div>
  )
}

export default FaceRecognitionRebuild
