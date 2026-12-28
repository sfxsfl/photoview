import React, { useEffect, useState } from 'react'
import { gql, useApolloClient, useMutation, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import Layout from '../../../components/layout/Layout'
import { Button, TextField } from '../../../primitives/form/Input'
import FaceCircleImage from '../FaceCircleImage'
import { SET_GROUP_LABEL_MUTATION } from '../PeoplePage'
import {
  setGroupLabel,
  setGroupLabelVariables,
} from '../__generated__/setGroupLabel'
import { SAME_NAME_FACE_GROUP_QUERY } from '../sameName'
import {
  sameNameFaceGroup,
  sameNameFaceGroupVariables,
} from '../__generated__/sameNameFaceGroup'
import { COMBINE_FACES_MUTATION } from '../SingleFaceGroup/MergeFaceGroupsModal'
import {
  combineFaces,
  combineFacesVariables,
} from '../SingleFaceGroup/__generated__/combineFaces'
import { CONFIRM_IMAGE_FACES_MUTATION } from '../SingleFaceGroup/faceActions'
import {
  confirmImageFaces,
  confirmImageFacesVariables,
} from '../SingleFaceGroup/__generated__/confirmImageFaces'
import {
  faceClusters,
  faceClustersVariables,
  faceClusters_faceClusters_clusters,
} from './__generated__/faceClusters'
import { refreshFaceClusters } from './__generated__/refreshFaceClusters'

export const FACE_CLUSTERS_QUERY = gql`
  query faceClusters($limit: Int, $offset: Int) {
    faceClusters(limit: $limit, offset: $offset) {
      computing
      computedAt
      total
      clusters {
        faceCount
        suggestion {
          id
          label
        }
        faceGroups {
          id
          imageFaceCount
          coverFace {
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

export const REFRESH_FACE_CLUSTERS_MUTATION = gql`
  mutation refreshFaceClusters {
    refreshFaceClusters {
      computing
    }
  }
`

// how many groups are shown at once, of how many read at once
export const CLUSTER_BATCH = 20
export const CLUSTER_FETCH = 100

type Cluster = faceClusters_faceClusters_clusters

const clusterKey = (c: Cluster) => c.faceGroups.map(g => g.id).join(',')

type ClusterCardProps = {
  cluster: Cluster
  onDone: (message: string | null) => void
}

/**
 * Unnamed people that look alike: name them in one go, give them to the
 * suggested person, or merge them. A click on a face leaves its person out.
 */
export const ClusterCard = ({ cluster, onDone }: ClusterCardProps) => {
  const { t } = useTranslation()
  const client = useApolloClient()
  const [excluded, setExcluded] = useState<Set<string>>(new Set())
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)

  const [combine] = useMutation<combineFaces, combineFacesVariables>(
    COMBINE_FACES_MUTATION
  )
  const [setLabel] = useMutation<setGroupLabel, setGroupLabelVariables>(
    SET_GROUP_LABEL_MUTATION
  )
  const [confirm] = useMutation<confirmImageFaces, confirmImageFacesVariables>(
    CONFIRM_IMAGE_FACES_MUTATION
  )

  const selected = cluster.faceGroups.filter(g => !excluded.has(g.id))
  const selectedFaces = selected.reduce((n, g) => n + g.imageFaceCount, 0)

  const toggle = (id: string) =>
    setExcluded(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  // puts the selected people together into destID; with a person that has a
  // name, the faces shown are confirmed: the user saw them
  const accept = async (
    destID: string,
    label: string | null,
    named: boolean,
    message: string
  ) => {
    setBusy(true)
    try {
      const srcIDs = selected.map(g => g.id).filter(id => id != destID)
      if (srcIDs.length > 0) await combine({ variables: { destID, srcIDs } })
      if (label) await setLabel({ variables: { groupID: destID, label } })
      const faceIDs = selected.flatMap(g =>
        g.coverFace ? [g.coverFace.id] : []
      )
      if (named && faceIDs.length > 0)
        await confirm({ variables: { imageFaceIDs: faceIDs } })
      onDone(message)
    } catch {
      // the error link shows the error
      setBusy(false)
    }
  }

  const acceptSuggestion = () => {
    if (!cluster.suggestion) return
    const person = cluster.suggestion.label ?? ''
    accept(
      cluster.suggestion.id,
      null,
      true,
      t('people_page.clusters.done_named', '{{count}} faces are {{name}}', {
        count: selectedFaces,
        name: person,
      })
    )
  }

  const acceptName = async () => {
    const label = name.trim()
    if (!label || selected.length == 0) return
    setBusy(true)
    // a person of this name of the same owner already: the faces join them
    let existing: string | null = null
    try {
      const { data } = await client.query<
        sameNameFaceGroup,
        sameNameFaceGroupVariables
      >({
        query: SAME_NAME_FACE_GROUP_QUERY,
        variables: { faceGroupID: selected[0].id, label },
        fetchPolicy: 'network-only',
      })
      existing = data.sameNameFaceGroup?.id ?? null
    } catch {
      setBusy(false)
      return
    }
    accept(
      existing ?? selected[0].id,
      existing ? null : label,
      true,
      t('people_page.clusters.done_named', '{{count}} faces are {{name}}', {
        count: selectedFaces,
        name: label,
      })
    )
  }

  const merge = () =>
    accept(
      selected[0].id,
      null,
      false,
      t('people_page.clusters.done_merged', '{{count}} people merged', {
        count: selected.length,
      })
    )

  return (
    <li
      className="border border-gray-200 dark:border-dark-border rounded-lg p-4"
      data-testid="face-cluster"
    >
      <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">
        {t(
          'people_page.clusters.summary',
          '{{faces}} faces of {{people}} unnamed people',
          { faces: selectedFaces, people: selected.length }
        )}
      </p>
      <ul className="flex flex-wrap gap-3 mb-4">
        {cluster.faceGroups.map(g => {
          const out = excluded.has(g.id)
          return (
            <li key={g.id}>
              <button
                type="button"
                onClick={() => toggle(g.id)}
                aria-pressed={out}
                title={
                  out
                    ? t('people_page.clusters.left_out', 'Left out')
                    : g.coverFace?.media.title
                }
                data-testid="cluster-person"
                className={`relative flex flex-col items-center ${
                  out ? 'opacity-40' : ''
                }`}
              >
                {g.coverFace && (
                  <FaceCircleImage
                    imageFace={g.coverFace}
                    selectable={true}
                    size="90px"
                  />
                )}
                {out && (
                  <span className="absolute top-0 right-0 bg-red-600 text-white rounded-full w-6 h-6 flex items-center justify-center">
                    ✕
                  </span>
                )}
                <span className="text-xs text-gray-500 mt-1">
                  {t('people_page.clusters.faces', '{{count}} faces', {
                    count: g.imageFaceCount,
                  })}
                </span>
              </button>
            </li>
          )
        })}
      </ul>

      <div className="flex flex-wrap items-center gap-2">
        {cluster.suggestion && (
          <Button
            variant="positive"
            disabled={busy || selected.length == 0}
            onClick={acceptSuggestion}
            data-testid="cluster-suggestion"
          >
            {t('people_page.clusters.is_suggestion', 'This is {{name}}', {
              name: cluster.suggestion.label,
            })}
          </Button>
        )}
        <form
          className="flex items-center gap-2"
          onSubmit={e => {
            e.preventDefault()
            acceptName()
          }}
        >
          <TextField
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder={t('people_page.clusters.name', 'Name')}
            aria-label={t('people_page.clusters.name', 'Name')}
            data-testid="cluster-name"
          />
          <Button
            type="submit"
            disabled={busy || !name.trim() || selected.length == 0}
            data-testid="cluster-name-submit"
          >
            {t('people_page.clusters.give_name', 'Give name')}
          </Button>
        </form>
        {selected.length > 1 && (
          <Button
            disabled={busy}
            onClick={merge}
            data-testid="cluster-merge"
            title={t(
              'people_page.clusters.merge_title',
              'One person without a name, to name later'
            )}
          >
            {t('people_page.clusters.merge', 'Only merge')}
          </Button>
        )}
        <Button
          disabled={busy}
          onClick={() => onDone(null)}
          data-testid="cluster-skip"
        >
          {t('people_page.clusters.skip', 'Skip')}
        </Button>
      </div>
    </li>
  )
}

/**
 * The unnamed people grouped by how alike they look: face recognition gives
 * a face to an unnamed person only when it is very close, so one real person
 * ends up as many. Here they are named in one go.
 */
export const FaceClustersPage = () => {
  const { t } = useTranslation()
  // groups handled or skipped: hidden until the page loads anew
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [status, setStatus] = useState<string | null>(null)

  const { data, loading, refetch, startPolling, stopPolling } = useQuery<
    faceClusters,
    faceClustersVariables
  >(FACE_CLUSTERS_QUERY, {
    variables: { limit: CLUSTER_FETCH, offset: 0 },
    fetchPolicy: 'network-only',
    notifyOnNetworkStatusChange: false,
  })
  const [refresh, { loading: refreshing }] = useMutation<refreshFaceClusters>(
    REFRESH_FACE_CLUSTERS_MUTATION
  )

  const list = data?.faceClusters
  const computing = list?.computing ?? false
  useEffect(() => {
    if (!computing) return
    startPolling(3000)
    return () => stopPolling()
  }, [computing, startPolling, stopPolling])

  const clusters = (list?.clusters ?? [])
    .filter(c => !hidden.has(clusterKey(c)))
    .slice(0, CLUSTER_BATCH)

  const done = (c: Cluster, message: string | null) => {
    setHidden(prev => new Set(prev).add(clusterKey(c)))
    if (message) setStatus(message)
  }

  const loadMore = async () => {
    setHidden(new Set())
    setStatus(null)
    await refetch()
    window.scrollTo({ top: 0 })
  }

  return (
    <Layout title={t('people_page.clusters.title', 'Group unknown people')}>
      <div className="mb-4">
        <Link
          to="/people"
          className="text-sm text-gray-600 dark:text-gray-400 hover:underline"
        >
          ← {t('title.people', 'People')}
        </Link>
        <h1 className="text-2xl mt-1">
          {t('people_page.clusters.heading', 'Who is this?')}
        </h1>
        <p className="text-sm text-gray-600 dark:text-gray-400 mt-1 max-w-3xl">
          {t(
            'people_page.clusters.description',
            'Unnamed people whose faces look alike, the most faces first: probably one person each. Click a face that does not belong; then give the group a name, or confirm the suggested person.'
          )}
        </p>
        <div className="flex flex-wrap items-center gap-3 mt-2">
          {list && !computing && list.computedAt && (
            <span className="text-sm" data-testid="clusters-info">
              {t(
                'people_page.clusters.info',
                '{{count}} groups, grouped {{time}}',
                {
                  count: list.total,
                  time: new Date(list.computedAt).toLocaleString(),
                }
              )}
            </span>
          )}
          <Button
            disabled={refreshing || computing}
            onClick={async () => {
              await refresh()
              setHidden(new Set())
              await refetch()
            }}
            data-testid="clusters-refresh"
            title={t(
              'people_page.clusters.refresh_title',
              'Group again with the names given since'
            )}
          >
            {t('people_page.clusters.refresh', 'Group again')}
          </Button>
        </div>
        {status && (
          <p className="text-sm mt-2 text-green-700 dark:text-green-400">
            {status}
          </p>
        )}
      </div>

      {computing && (
        <p data-testid="clusters-computing">
          {t(
            'people_page.clusters.computing',
            'Grouping the unnamed people… this takes up to a few minutes.'
          )}
        </p>
      )}

      {!loading && !computing && list && clusters.length == 0 && (
        <div data-testid="clusters-empty">
          {list.total > hidden.size ? (
            <Button onClick={loadMore} data-testid="clusters-more">
              {t('people_page.clusters.more', 'Load the next groups')}
            </Button>
          ) : (
            <p>
              {t(
                'people_page.clusters.empty',
                'No unnamed people that look alike.'
              )}
            </p>
          )}
        </div>
      )}

      <ul className="flex flex-col gap-4">
        {clusters.map(c => (
          <ClusterCard
            key={clusterKey(c)}
            cluster={c}
            onDone={message => done(c, message)}
          />
        ))}
      </ul>
    </Layout>
  )
}

export default FaceClustersPage
