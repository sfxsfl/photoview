import React, { useEffect, useMemo, useReducer, useState } from 'react'
import { gql, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'
import Layout from '../../components/layout/Layout'
import AlbumBoxes from '../../components/albumGallery/AlbumBoxes'
import { VirtualFolderBox } from '../../components/albumGallery/VirtualFolderBox'
import MediaGallery, {
  MEDIA_GALLERY_FRAGMENT,
} from '../../components/photoGallery/MediaGallery'
import {
  mediaGalleryReducer,
  urlPresentModeSetupHook,
} from '../../components/photoGallery/mediaGalleryReducer'
import {
  SidebarAlbumSharedWith,
  SidebarMediaSharedWith,
} from '../../components/sidebar/SharedWith'
import Dropdown from '../../primitives/form/Dropdown'
import Loader from '../../primitives/Loader'
import {
  OrderDirection,
  SharedMediaOrder,
} from '../../__generated__/globalTypes'
import { sharedWithMePage } from './__generated__/sharedWithMePage'
import {
  sharedWithMeMediaPage,
  sharedWithMeMediaPageVariables,
} from './__generated__/sharedWithMeMediaPage'
import { sharedByMePage } from './__generated__/sharedByMePage'
import {
  sharedByMeMediaPage,
  sharedByMeMediaPageVariables,
} from './__generated__/sharedByMeMediaPage'

export const SHARED_WITH_ME_QUERY = gql`
  query sharedWithMePage {
    sharedWithMe {
      albums {
        id
        sharedBy {
          id
          username
        }
        album {
          id
          title
          thumbnail {
            id
            thumbnail {
              url
            }
          }
        }
      }
      media {
        id
        sharedBy {
          id
          username
        }
      }
    }
  }
`

export const SHARED_WITH_ME_MEDIA_QUERY = gql`
  ${MEDIA_GALLERY_FRAGMENT}

  query sharedWithMeMediaPage(
    $sharedById: ID
    $orderBy: SharedMediaOrder
    $orderDirection: OrderDirection
  ) {
    sharedWithMeMedia(
      sharedById: $sharedById
      orderBy: $orderBy
      orderDirection: $orderDirection
    ) {
      sharedAt
      sharedBy {
        id
        username
      }
      media {
        ...MediaGalleryFields
      }
    }
  }
`

export const SHARED_BY_ME_QUERY = gql`
  query sharedByMePage {
    sharedByMe {
      albums {
        id
        group {
          id
          name
        }
        user {
          id
          username
        }
        album {
          id
          title
        }
      }
      media {
        id
        group {
          id
          name
        }
        user {
          id
          username
        }
        media {
          id
          title
        }
      }
    }
  }
`

export const SHARED_BY_ME_MEDIA_QUERY = gql`
  ${MEDIA_GALLERY_FRAGMENT}

  query sharedByMeMediaPage(
    $groupId: ID
    $userId: ID
    $orderBy: SharedMediaOrder
    $orderDirection: OrderDirection
  ) {
    sharedByMeMedia(
      groupId: $groupId
      userId: $userId
      orderBy: $orderBy
      orderDirection: $orderDirection
    ) {
      sharedAt
      media {
        ...MediaGalleryFields
      }
    }
  }
`

type Sorting = {
  orderBy: SharedMediaOrder
  orderDirection: OrderDirection
}

const defaultSorting: Sorting = {
  orderBy: SharedMediaOrder.DATE_SHOT,
  orderDirection: OrderDirection.DESC,
}

const SortControls = ({
  sorting,
  setSorting,
}: {
  sorting: Sorting
  setSorting(sorting: Sorting): void
}) => {
  const { t } = useTranslation()

  return (
    <>
      <Dropdown
        aria-label={t('shared_page.sort_by', 'Sort by')}
        selected={sorting.orderBy}
        setSelected={value =>
          setSorting({ ...sorting, orderBy: value as SharedMediaOrder })
        }
        items={[
          {
            value: SharedMediaOrder.DATE_SHOT,
            label: t('shared_page.order.date_shot', 'Date taken'),
          },
          {
            value: SharedMediaOrder.DATE_SHARED,
            label: t('shared_page.order.date_shared', 'Date shared'),
          },
        ]}
      />
      <Dropdown
        aria-label={t('shared_page.sort_direction', 'Sort direction')}
        selected={sorting.orderDirection}
        setSelected={value =>
          setSorting({ ...sorting, orderDirection: value as OrderDirection })
        }
        items={[
          {
            value: OrderDirection.DESC,
            label: t('shared_page.order.newest_first', 'Newest first'),
          },
          {
            value: OrderDirection.ASC,
            label: t('shared_page.order.oldest_first', 'Oldest first'),
          },
        ]}
      />
    </>
  )
}

type GalleryMedia = sharedWithMeMediaPage['sharedWithMeMedia'][number]['media']

const SharedMediaGallery = ({
  media,
  loading,
}: {
  media: GalleryMedia[]
  loading: boolean
}) => {
  const [mediaState, dispatchMedia] = useReducer(mediaGalleryReducer, {
    presenting: false,
    activeIndex: -1,
    media: [],
  })

  useEffect(() => {
    dispatchMedia({ type: 'replaceMedia', media })
  }, [media])

  urlPresentModeSetupHook({
    dispatchMedia,
    openPresentMode: event => {
      dispatchMedia({
        type: 'openPresentMode',
        activeIndex: event.state.activeIndex,
      })
    },
  })

  return (
    <MediaGallery
      loading={loading}
      mediaState={mediaState}
      dispatchMedia={dispatchMedia}
    />
  )
}

const Toolbar = ({ children }: { children: React.ReactNode }) => (
  <div className="flex flex-wrap items-center gap-2 mb-4">{children}</div>
)

const SectionHeading = ({ children }: { children: React.ReactNode }) => (
  <h2 className="text-xl mt-6">{children}</h2>
)

/** Everything others shared with the user: their folders and all photos */
export const SharedWithMePage = () => {
  const { t } = useTranslation()
  const [sharedById, setSharedById] = useState('')
  const [sorting, setSorting] = useState(defaultSorting)

  const { data: shared } = useQuery<sharedWithMePage>(SHARED_WITH_ME_QUERY, {
    fetchPolicy: 'cache-and-network',
  })
  const { data, loading, error } = useQuery<
    sharedWithMeMediaPage,
    sharedWithMeMediaPageVariables
  >(SHARED_WITH_ME_MEDIA_QUERY, {
    variables: { sharedById: sharedById || null, ...sorting },
    fetchPolicy: 'cache-and-network',
  })

  // The people who shared something, for the filter
  const sharers = new Map<string, string>()
  shared?.sharedWithMe.albums.forEach(s =>
    sharers.set(s.sharedBy.id, s.sharedBy.username)
  )
  shared?.sharedWithMe.media.forEach(s =>
    sharers.set(s.sharedBy.id, s.sharedBy.username)
  )

  const albums = (shared?.sharedWithMe.albums ?? [])
    .filter(s => !sharedById || s.sharedBy.id === sharedById)
    .map(s => s.album)
  const media = useMemo(
    () => data?.sharedWithMeMedia.map(item => item.media) ?? [],
    [data]
  )
  const nothingShared = shared && sharers.size === 0

  return (
    <Layout title={t('shared_page.title', 'Shared with me')}>
      <h1 className="text-2xl mb-4">
        {t('shared_page.title', 'Shared with me')}
      </h1>
      {nothingShared ? (
        <p className="text-gray-600 dark:text-gray-400">
          {t(
            'shared_page.nothing_shared',
            'Nothing has been shared with you yet'
          )}
        </p>
      ) : (
        <>
          <Toolbar>
            <Dropdown
              aria-label={t('shared_page.shared_by', 'Shared by')}
              selected={sharedById}
              setSelected={setSharedById}
              items={[
                {
                  value: '',
                  label: t('shared_page.everyone', 'Everyone'),
                },
                ...[...sharers].map(([id, username]) => ({
                  value: id,
                  label: username,
                })),
              ]}
            />
            <SortControls sorting={sorting} setSorting={setSorting} />
          </Toolbar>
          {albums.length > 0 && (
            <>
              <SectionHeading>
                {t('shared_page.folders', 'Folders')}
              </SectionHeading>
              <AlbumBoxes albums={albums} />
            </>
          )}
          <SectionHeading>{t('shared_page.photos', 'Photos')}</SectionHeading>
          {error && <div>{error.message}</div>}
          <Loader active={loading && !data} />
          <SharedMediaGallery media={media} loading={loading} />
        </>
      )}
    </Layout>
  )
}

type Recipient = {
  kind: 'group' | 'user'
  id: string
  name: string
}

const recipientOf = (share: {
  group: { id: string; name: string } | null
  user: { id: string; username: string } | null
}): Recipient =>
  share.group
    ? { kind: 'group', id: share.group.id, name: share.group.name }
    : {
        kind: 'user',
        id: share.user?.id ?? '',
        name: share.user?.username ?? '',
      }

const recipientKey = (r: Pick<Recipient, 'kind' | 'id'>) => `${r.kind}:${r.id}`

/** A folder for each group and user the user shared something with */
type SharedByMeShares = sharedByMePage['sharedByMe']

/** One row per shared folder or photo, with who it is shared with; the owner can add and remove recipients there */
const SharedItemsTable = ({
  albums,
  media,
}: {
  albums: SharedByMeShares['albums']
  media: SharedByMeShares['media']
}) => {
  const { t } = useTranslation()

  // An item shared with several recipients has one share each; list it once
  const uniqueBy = <T,>(items: T[], key: (item: T) => string) => [
    ...new Map(items.map(item => [key(item), item])).values(),
  ]
  const rows = [
    ...uniqueBy(albums, s => s.album.id).map(share => ({
      key: `album-${share.album.id}`,
      item: <Link to={`/album/${share.album.id}`}>{share.album.title}</Link>,
      kind: t('shared_page.kind_folder', 'Folder'),
      editor: <SidebarAlbumSharedWith id={share.album.id} inline />,
    })),
    ...uniqueBy(media, s => s.media.id).map(share => ({
      key: `media-${share.media.id}`,
      item: share.media.title,
      kind: t('shared_page.kind_photo', 'Photo'),
      editor: <SidebarMediaSharedWith id={share.media.id} inline />,
    })),
  ]

  if (rows.length === 0) return null

  return (
    <table className="w-full text-left mb-6">
      <thead>
        <tr className="text-sm text-gray-600 dark:text-gray-400 border-b border-gray-200 dark:border-dark-border">
          <th className="py-1 pr-4 font-normal">
            {t('shared_by_me_page.item', 'Folder or photo')}
          </th>
          <th className="py-1 pr-4 font-normal">
            {t('shared_by_me_page.kind', 'Type')}
          </th>
          <th className="py-1 font-normal">
            {t('sidebar.shared_with.title', 'Shared with')}
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map(row => (
          <tr
            key={row.key}
            className="border-b border-gray-100 dark:border-dark-border align-top"
          >
            <td className="py-2 pr-4">{row.item}</td>
            <td className="py-2 pr-4 text-sm text-gray-600 dark:text-gray-400">
              {row.kind}
            </td>
            <td className="py-2">{row.editor}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export const SharedByMePage = () => {
  const { t } = useTranslation()
  const { data, loading, error } = useQuery<sharedByMePage>(
    SHARED_BY_ME_QUERY,
    { fetchPolicy: 'cache-and-network' }
  )

  const recipients = new Map<string, Recipient>()
  data?.sharedByMe.albums.forEach(s => {
    const r = recipientOf(s)
    recipients.set(recipientKey(r), r)
  })
  data?.sharedByMe.media.forEach(s => {
    const r = recipientOf(s)
    recipients.set(recipientKey(r), r)
  })

  return (
    <Layout title={t('shared_by_me_page.title', 'Shared by me')}>
      <h1 className="text-2xl mb-2">
        {t('shared_by_me_page.title', 'Shared by me')}
      </h1>
      <p className="text-sm text-gray-600 dark:text-gray-400 mb-4 max-w-3xl">
        {t(
          'shared_by_me_page.description',
          'Share folders and photos from the sidebar of an album or photo, in the "Shared with" section. Here you can add or remove who they are shared with.'
        )}
      </p>
      {error && <div>{error.message}</div>}
      <Loader active={loading && !data} />
      {data && recipients.size === 0 && (
        <p className="text-gray-600 dark:text-gray-400">
          {t(
            'shared_by_me_page.nothing_shared',
            "You haven't shared anything yet"
          )}
        </p>
      )}
      <div className="-mx-3 my-6">
        {[...recipients.values()].map(r => (
          <VirtualFolderBox
            key={recipientKey(r)}
            title={`${r.name} →`}
            link={`/shared-by-me/${r.kind}/${r.id}`}
          />
        ))}
      </div>
      {data && recipients.size > 0 && (
        <>
          <h2 className="text-xl mt-2 mb-2">
            {t('shared_by_me_page.items', 'Shared folders and photos')}
          </h2>
          <SharedItemsTable
            albums={data.sharedByMe.albums}
            media={data.sharedByMe.media}
          />
        </>
      )}
    </Layout>
  )
}

/** What the user shared with one group or user, with its recipients to edit */
export const SharedByMeRecipientPage = () => {
  const { t } = useTranslation()
  const { kind, id } = useParams()
  const [sorting, setSorting] = useState(defaultSorting)

  const { data: shares } = useQuery<sharedByMePage>(SHARED_BY_ME_QUERY, {
    fetchPolicy: 'cache-and-network',
  })
  const { data, loading, error } = useQuery<
    sharedByMeMediaPage,
    sharedByMeMediaPageVariables
  >(SHARED_BY_ME_MEDIA_QUERY, {
    variables: {
      groupId: kind === 'group' ? id : null,
      userId: kind === 'user' ? id : null,
      ...sorting,
    },
    fetchPolicy: 'cache-and-network',
  })

  const media = useMemo(
    () => data?.sharedByMeMedia.map(item => item.media) ?? [],
    [data]
  )

  const isRecipient = (share: Parameters<typeof recipientOf>[0]) =>
    recipientKey(recipientOf(share)) === `${kind ?? ''}:${id ?? ''}`
  const albumShares = shares?.sharedByMe.albums.filter(isRecipient) ?? []
  const mediaShares = shares?.sharedByMe.media.filter(isRecipient) ?? []
  const name =
    [...albumShares, ...mediaShares].map(s => recipientOf(s).name)[0] ?? ''
  const title = `${name} →`

  return (
    <Layout title={title}>
      <Link to="/shared-by-me" className="text-sm hover:underline">
        ← {t('shared_by_me_page.title', 'Shared by me')}
      </Link>
      <h1 className="text-2xl mt-1 mb-4">{title}</h1>
      {shares && albumShares.length + mediaShares.length === 0 && (
        <p className="text-gray-600 dark:text-gray-400 mb-4">
          {t(
            'shared_by_me_page.nothing_shared',
            "You haven't shared anything yet"
          )}
        </p>
      )}
      <SharedItemsTable albums={albumShares} media={mediaShares} />
      <Toolbar>
        <SortControls sorting={sorting} setSorting={setSorting} />
      </Toolbar>
      {error && <div>{error.message}</div>}
      <SharedMediaGallery media={media} loading={loading} />
    </Layout>
  )
}

export default SharedWithMePage
