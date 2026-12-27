import React, { useEffect, useState } from 'react'
import { gql, useMutation, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import { Button, TextField } from '../../primitives/form/Input'
import Dropdown from '../../primitives/form/Dropdown'
import {
  InputLabelDescription,
  InputLabelTitle,
  SectionTitle,
} from './SettingsPage'
import { faceServiceStatus } from './__generated__/faceServiceStatus'
import {
  updateFaceServiceSettings,
  updateFaceServiceSettingsVariables,
} from './__generated__/updateFaceServiceSettings'
import { retryFailedFaceAnalyses } from './__generated__/retryFailedFaceAnalyses'

const STATUS_FIELDS = `
  external
  keySet
  settings {
    model
    models
    detThreshold
    minFace
    namedSimilarity
    unnamedSimilarity
    paused
  }
  photos
  analyzed
  failed
  pending
  faces
  perMinute
  lastSeen
  failures {
    mediaID
    path
    error
  }
`

export const FACE_SERVICE_STATUS_QUERY = gql`
  query faceServiceStatus {
    faceServiceStatus {
      ${STATUS_FIELDS}
    }
  }
`

export const UPDATE_FACE_SERVICE_SETTINGS_MUTATION = gql`
  mutation updateFaceServiceSettings($input: FaceServiceSettingsInput!) {
    updateFaceServiceSettings(input: $input) {
      ${STATUS_FIELDS}
    }
  }
`

export const RETRY_FAILED_FACE_ANALYSES_MUTATION = gql`
  mutation retryFailedFaceAnalyses {
    retryFailedFaceAnalyses
  }
`

type Draft = {
  model: string
  detThreshold: string
  minFace: string
  namedSimilarity: string
  unnamedSimilarity: string
}

// the face service asks every minute; longer silence means it isn't running
const ONLINE_SECONDS = 180

/** Admin setting: status and settings of the external face service */
const FaceServiceSettings = () => {
  const { t } = useTranslation()
  const { data, refetch } = useQuery<faceServiceStatus>(
    FACE_SERVICE_STATUS_QUERY,
    { pollInterval: 10000 }
  )
  const status = data?.faceServiceStatus

  const [draft, setDraft] = useState<Draft | null>(null)
  useEffect(() => {
    if (status && draft === null) {
      const s = status.settings
      setDraft({
        model: s.model,
        detThreshold: String(s.detThreshold),
        minFace: String(s.minFace),
        namedSimilarity: String(s.namedSimilarity),
        unnamedSimilarity: String(s.unnamedSimilarity),
      })
    }
  }, [status])

  const [update, updateState] = useMutation<
    updateFaceServiceSettings,
    updateFaceServiceSettingsVariables
  >(UPDATE_FACE_SERVICE_SETTINGS_MUTATION, {
    update(cache, { data }) {
      if (data)
        cache.writeQuery({
          query: FACE_SERVICE_STATUS_QUERY,
          data: { faceServiceStatus: data.updateFaceServiceSettings },
        })
    },
  })
  const [retry, retryState] = useMutation<retryFailedFaceAnalyses>(
    RETRY_FAILED_FACE_ANALYSES_MUTATION
  )
  const [saved, setSaved] = useState(false)

  if (!status || !draft) return null

  const title = (
    <SectionTitle>
      {t('settings.face_service.title', 'External face recognition')}
    </SectionTitle>
  )

  if (!status.external) {
    return (
      <div data-testid="face-service">
        {title}
        <InputLabelDescription>
          {t(
            'settings.face_service.off',
            'Faces are found by the built-in recognition. To use the faster face service container, set PHOTOVIEW_FACE_ENGINE=external and PHOTOVIEW_FACE_API_KEY for Photoview and start the face service.'
          )}
        </InputLabelDescription>
      </div>
    )
  }

  const settings = status.settings
  const lastSeen = status.lastSeen ? new Date(status.lastSeen) : null
  const online =
    lastSeen !== null &&
    (Date.now() - lastSeen.getTime()) / 1000 < ONLINE_SECONDS
  const percent =
    status.photos > 0
      ? Math.min(100, Math.floor((status.analyzed / status.photos) * 100))
      : 0
  const hoursLeft =
    status.perMinute > 0 ? status.pending / status.perMinute / 60 : null

  const save = (event: React.FormEvent) => {
    event.preventDefault()
    setSaved(false)
    update({
      variables: {
        input: {
          model: draft.model,
          detThreshold: parseFloat(draft.detThreshold),
          minFace: parseInt(draft.minFace),
          namedSimilarity: parseFloat(draft.namedSimilarity),
          unnamedSimilarity: parseFloat(draft.unnamedSimilarity),
        },
      },
    })
      .then(() => setSaved(true))
      .catch(() => {
        // shown below
      })
  }

  const changeModel = (model: string) => {
    if (
      model !== settings.model &&
      !window.confirm(
        t(
          'settings.face_service.confirm_model',
          'Analyze all photos again with {{model}}? Faces of the two models cannot be compared. Names stay with the faces at the same place.',
          { model }
        )
      )
    )
      return
    setDraft({ ...draft, model })
  }

  const field = (
    key: keyof Draft,
    label: string,
    description: string,
    props: React.InputHTMLAttributes<HTMLInputElement>
  ) => (
    <div>
      <label htmlFor={`face_service_${key}`}>
        <InputLabelTitle>{label}</InputLabelTitle>
        <InputLabelDescription>{description}</InputLabelDescription>
      </label>
      <TextField
        id={`face_service_${key}`}
        type="number"
        value={draft[key]}
        onChange={e => setDraft({ ...draft, [key]: e.target.value })}
        {...props}
      />
    </div>
  )

  return (
    <div data-testid="face-service">
      {title}

      <p className="text-sm" role="status" data-testid="face-service-state">
        {settings.paused
          ? t('settings.face_service.state_paused', 'Paused')
          : online
          ? t('settings.face_service.state_online', 'Face service is running')
          : t(
              'settings.face_service.state_offline',
              'Face service is not running'
            )}
        {lastSeen &&
          ' · ' +
            t('settings.face_service.last_seen', 'last request {{time}}', {
              time: lastSeen.toLocaleTimeString(),
            })}
        {!status.keySet &&
          ' · ' +
            t(
              'settings.face_service.no_key',
              'PHOTOVIEW_FACE_API_KEY is not set'
            )}
      </p>

      <div className="mt-3" data-testid="face-service-progress">
        <div className="h-2 w-full max-w-md rounded bg-gray-200 dark:bg-dark-input-bg">
          <div
            className="h-2 rounded bg-blue-500"
            style={{ width: `${percent}%` }}
          />
        </div>
        <p className="text-sm mt-1">
          {t(
            'settings.face_service.progress',
            '{{analyzed}} of {{photos}} photos analyzed ({{percent}} %), {{faces}} faces, {{pending}} waiting',
            {
              analyzed: status.analyzed,
              photos: status.photos,
              percent,
              faces: status.faces,
              pending: status.pending,
            }
          )}
          {status.perMinute > 0 &&
            ' · ' +
              t(
                'settings.face_service.rate',
                '{{rate}} photos per minute, about {{hours}} h left',
                {
                  rate: Math.round(status.perMinute),
                  hours: hoursLeft !== null ? hoursLeft.toFixed(1) : '–',
                }
              )}
        </p>
      </div>

      <div className="flex gap-2 mt-3">
        <Button
          disabled={updateState.loading}
          onClick={() =>
            update({ variables: { input: { paused: !settings.paused } } })
          }
          data-testid="face-service-pause"
        >
          {settings.paused
            ? t('settings.face_service.resume', 'Resume')
            : t('settings.face_service.pause', 'Pause')}
        </Button>
        {status.failed > 0 && (
          <Button
            disabled={retryState.loading}
            onClick={() => retry().then(() => refetch())}
          >
            {t(
              'settings.face_service.retry',
              'Try {{count}} unreadable photos again',
              { count: status.failed }
            )}
          </Button>
        )}
      </div>

      <form onSubmit={save} className="max-w-xl">
        <InputLabelTitle>
          {t('settings.face_service.model', 'Model')}
        </InputLabelTitle>
        <InputLabelDescription>
          {t(
            'settings.face_service.model_description',
            'buffalo_l is accurate, buffalo_s about 10 times faster. A change analyzes all photos again.'
          )}
        </InputLabelDescription>
        <Dropdown
          aria-label={t('settings.face_service.model', 'Model')}
          className="min-w-[10rem]"
          items={settings.models.map(m => ({ value: m, label: m }))}
          selected={draft.model}
          setSelected={changeModel}
        />

        {field(
          'detThreshold',
          t('settings.face_service.det_threshold', 'Detection certainty'),
          t(
            'settings.face_service.det_threshold_description',
            'How sure the detector must be that it found a face, 0.2 to 0.95. Higher: fewer false faces, but faces turned away are missed. Applies to photos analyzed from now on.'
          ),
          { min: 0.2, max: 0.95, step: 0.05 }
        )}
        {field(
          'minFace',
          t('settings.face_service.min_face', 'Smallest face (pixels)'),
          t(
            'settings.face_service.min_face_description',
            'Smaller faces, e.g. in the background of group photos, are ignored. Applies to photos analyzed from now on.'
          ),
          { min: 8, max: 400, step: 1 }
        )}
        {field(
          'namedSimilarity',
          t(
            'settings.face_service.named_similarity',
            'Similarity for named persons'
          ),
          t(
            'settings.face_service.named_similarity_description',
            'From this similarity (0.2 to 0.9) a face is given to a person with a name. Lower: more faces are recognized, but more mistakes. Faces of one person are mostly above 0.5, of different persons below 0.25.'
          ),
          { min: 0.2, max: 0.9, step: 0.01 }
        )}
        {field(
          'unnamedSimilarity',
          t(
            'settings.face_service.unnamed_similarity',
            'Similarity for unnamed persons'
          ),
          t(
            'settings.face_service.unnamed_similarity_description',
            'From this similarity faces without a name are put together as one person. At least as high as for named persons.'
          ),
          { min: 0.2, max: 0.9, step: 0.01 }
        )}

        <div className="flex items-center gap-3 mt-4">
          <Button
            type="submit"
            disabled={updateState.loading}
            data-testid="face-service-save"
          >
            {t('settings.face_service.save', 'Save settings')}
          </Button>
          {saved && !updateState.error && (
            <span className="text-sm" role="status">
              {t('settings.face_service.saved', 'Saved')}
            </span>
          )}
        </div>
        {updateState.error && (
          <p role="alert" className="mt-2 text-red-700 dark:text-red-400">
            {updateState.error.message}
          </p>
        )}
      </form>

      {status.failures.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer">
            {t(
              'settings.face_service.failures',
              'Photos that could not be analyzed ({{count}})',
              { count: status.failed }
            )}
          </summary>
          <ul className="mt-2 space-y-1">
            {status.failures.map(f => (
              <li key={f.mediaID} className="break-all">
                <span className="font-mono">{f.path}</span>: {f.error}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

export default FaceServiceSettings
