import React, { useState } from 'react'
import { gql, useMutation, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import { SidebarSection, SidebarSectionTitle } from './SidebarComponents'
import Dropdown from '../../primitives/form/Dropdown'
import { Button } from '../../primitives/form/Input'
import {
  sidebarAlbumSharedWith,
  sidebarAlbumSharedWithVariables,
} from './__generated__/sidebarAlbumSharedWith'
import {
  sidebarMediaSharedWith,
  sidebarMediaSharedWithVariables,
} from './__generated__/sidebarMediaSharedWith'
import { sidebarShareTargets } from './__generated__/sidebarShareTargets'

export const ALBUM_SHARED_WITH_QUERY = gql`
  query sidebarAlbumSharedWith($id: ID!) {
    album(id: $id) {
      id
      canShare
      sharedWith {
        id
        group {
          id
          name
        }
        user {
          id
          username
        }
      }
    }
  }
`

export const MEDIA_SHARED_WITH_QUERY = gql`
  query sidebarMediaSharedWith($id: ID!) {
    media(id: $id) {
      id
      canShare
      sharedWith {
        id
        group {
          id
          name
        }
        user {
          id
          username
        }
      }
    }
  }
`

export const SHARE_TARGETS_QUERY = gql`
  query sidebarShareTargets {
    shareTargets {
      groups {
        id
        name
      }
      users {
        id
        username
      }
    }
  }
`

export const SHARE_ALBUM_WITH_MUTATION = gql`
  mutation sidebarShareAlbumWith($albumId: ID!, $groupId: ID, $userId: ID) {
    shareAlbumWith(albumId: $albumId, groupId: $groupId, userId: $userId) {
      id
    }
  }
`

export const UNSHARE_ALBUM_WITH_MUTATION = gql`
  mutation sidebarUnshareAlbumWith($shareId: ID!) {
    unshareAlbumWith(shareId: $shareId) {
      id
    }
  }
`

export const SHARE_MEDIA_WITH_MUTATION = gql`
  mutation sidebarShareMediaWith($mediaId: ID!, $groupId: ID, $userId: ID) {
    shareMediaWith(mediaId: $mediaId, groupId: $groupId, userId: $userId) {
      id
    }
  }
`

export const UNSHARE_MEDIA_WITH_MUTATION = gql`
  mutation sidebarUnshareMediaWith($shareId: ID!) {
    unshareMediaWith(shareId: $shareId) {
      id
    }
  }
`

type Share = {
  id: string
  group: { id: string; name: string } | null
  user: { id: string; username: string } | null
}

type SharedWithListProps = {
  shares: Share[]
  onShare(target: { groupId?: string; userId?: string }): void
  onUnshare(shareId: string): void
  busy: boolean
  error: string | null
  /** Compact layout for tables outside the sidebar, with a button to stop all sharing */
  inline?: boolean
}

// Lists who an album or media is shared with, and lets its owner add or remove groups and users
const SharedWithList = ({
  shares,
  onShare,
  onUnshare,
  busy,
  error,
  inline = false,
}: SharedWithListProps) => {
  const { t } = useTranslation()
  const { data: targets } = useQuery<sidebarShareTargets>(SHARE_TARGETS_QUERY)

  const sharedGroups = new Set(shares.map(s => s.group?.id).filter(Boolean))
  const sharedUsers = new Set(shares.map(s => s.user?.id).filter(Boolean))

  const groupItems = (targets?.shareTargets.groups ?? [])
    .filter(group => !sharedGroups.has(group.id))
    .map(group => ({
      value: `group:${group.id}`,
      label: t('sidebar.shared_with.group', '{{name}} (group)', {
        name: group.name,
      }),
    }))
  const userItems = (targets?.shareTargets.users ?? [])
    .filter(user => !sharedUsers.has(user.id))
    .map(user => ({ value: `user:${user.id}`, label: user.username }))

  const shareLabel = (share: Share) =>
    share.group
      ? t('sidebar.shared_with.group', '{{name}} (group)', {
          name: share.group.name,
        })
      : share.user?.username

  const addDropdown =
    groupItems.length + userItems.length > 0 ? (
      <Dropdown
        className={inline ? 'w-56' : 'mt-2 w-full'}
        aria-label={t('sidebar.shared_with.add', 'Share with group or user')}
        disabled={busy}
        selected=""
        items={[
          {
            value: '',
            label:
              t('sidebar.shared_with.add', 'Share with group or user') + '…',
          },
          ...groupItems,
          ...userItems,
        ]}
        setSelected={value => {
          const [kind, id] = value.split(':')
          if (kind === 'group') onShare({ groupId: id })
          if (kind === 'user') onShare({ userId: id })
        }}
      />
    ) : null

  const errorMessage = error && (
    <p role="alert" className="mt-2 text-sm text-red-600">
      {error}
    </p>
  )

  if (inline) {
    return (
      <div>
        <ul className="flex flex-wrap items-center gap-2">
          {shares.map(share => (
            <li
              key={share.id}
              className="flex items-center gap-1 rounded-full bg-gray-100 dark:bg-dark-bg2 pl-3 pr-1 py-0.5 text-sm"
            >
              <span>{shareLabel(share)}</span>
              <button
                type="button"
                className="rounded-full w-6 h-6 text-gray-500 hover:bg-red-100 hover:text-red-700 disabled:opacity-50"
                disabled={busy}
                title={t('sidebar.shared_with.unshare', 'Stop sharing')}
                aria-label={`${t(
                  'sidebar.shared_with.unshare',
                  'Stop sharing'
                )}: ${shareLabel(share) ?? ''}`}
                onClick={() => onUnshare(share.id)}
              >
                ✕
              </button>
            </li>
          ))}
          <li>{addDropdown}</li>
          {shares.length > 0 && (
            <li>
              <Button
                variant="negative"
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(
                      t(
                        'sidebar.shared_with.unshare_all_confirm',
                        'Stop sharing this with everyone?'
                      )
                    )
                  )
                    shares.forEach(share => onUnshare(share.id))
                }}
              >
                {t('sidebar.shared_with.unshare_all', 'Stop sharing with all')}
              </Button>
            </li>
          )}
        </ul>
        {errorMessage}
      </div>
    )
  }

  return (
    <SidebarSection>
      <SidebarSectionTitle>
        {t('sidebar.shared_with.title', 'Shared with')}
      </SidebarSectionTitle>
      <div className="mx-4">
        {shares.length === 0 && (
          <p className="text-sm text-gray-600 dark:text-gray-400 mb-2">
            {t('sidebar.shared_with.nobody', 'Not shared with anyone yet')}
          </p>
        )}
        <ul>
          {shares.map(share => (
            <li
              key={share.id}
              className="flex justify-between items-center gap-2 mb-1"
            >
              <span>{shareLabel(share)}</span>
              <Button
                variant="negative"
                className="px-2"
                disabled={busy}
                title={t('sidebar.shared_with.unshare', 'Stop sharing')}
                onClick={() => onUnshare(share.id)}
              >
                ✕
              </Button>
            </li>
          ))}
        </ul>
        {addDropdown}
        {errorMessage}
      </div>
    </SidebarSection>
  )
}

// Mutations change what other pages show, so their cached lists are dropped
const SHARE_REFETCH = [
  'sharedWithMePage',
  'sharedWithMeMediaPage',
  'sharedByMePage',
  'sharedByMeMediaPage',
]

export const SidebarAlbumSharedWith = ({
  id,
  inline = false,
}: {
  id: string
  inline?: boolean
}) => {
  const [error, setError] = useState<string | null>(null)
  const { data } = useQuery<
    sidebarAlbumSharedWith,
    sidebarAlbumSharedWithVariables
  >(ALBUM_SHARED_WITH_QUERY, { variables: { id } })

  const options = {
    refetchQueries: [
      { query: ALBUM_SHARED_WITH_QUERY, variables: { id } },
      ...SHARE_REFETCH,
    ],
    awaitRefetchQueries: true,
    onError: (err: Error) => setError(err.message),
    onCompleted: () => setError(null),
  }
  const [share, { loading: sharing }] = useMutation(
    SHARE_ALBUM_WITH_MUTATION,
    options
  )
  const [unshare, { loading: unsharing }] = useMutation(
    UNSHARE_ALBUM_WITH_MUTATION,
    options
  )

  if (!data?.album.canShare) return null

  return (
    <SharedWithList
      shares={data.album.sharedWith}
      busy={sharing || unsharing}
      error={error}
      inline={inline}
      onShare={target => share({ variables: { albumId: id, ...target } })}
      onUnshare={shareId => unshare({ variables: { shareId } })}
    />
  )
}

export const SidebarMediaSharedWith = ({
  id,
  inline = false,
}: {
  id: string
  inline?: boolean
}) => {
  const [error, setError] = useState<string | null>(null)
  const { data } = useQuery<
    sidebarMediaSharedWith,
    sidebarMediaSharedWithVariables
  >(MEDIA_SHARED_WITH_QUERY, { variables: { id } })

  const options = {
    refetchQueries: [
      { query: MEDIA_SHARED_WITH_QUERY, variables: { id } },
      ...SHARE_REFETCH,
    ],
    awaitRefetchQueries: true,
    onError: (err: Error) => setError(err.message),
    onCompleted: () => setError(null),
  }
  const [share, { loading: sharing }] = useMutation(
    SHARE_MEDIA_WITH_MUTATION,
    options
  )
  const [unshare, { loading: unsharing }] = useMutation(
    UNSHARE_MEDIA_WITH_MUTATION,
    options
  )

  if (!data?.media.canShare) return null

  return (
    <SharedWithList
      shares={data.media.sharedWith}
      busy={sharing || unsharing}
      error={error}
      inline={inline}
      onShare={target => share({ variables: { mediaId: id, ...target } })}
      onUnshare={shareId => unshare({ variables: { shareId } })}
    />
  )
}
