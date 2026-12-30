import React from 'react'
import {
  Navigate,
  useNavigate,
  NavigateFunction,
  Outlet,
  useRoutes,
} from 'react-router-dom'

import Layout from '../layout/Layout'
import { authToken, clearTokenCookie } from '../../helpers/authentication'
import { TFunction, useTranslation } from 'react-i18next'
import Loader from '../../primitives/Loader'
import AuthorizedRoute from './AuthorizedRoute'

const AlbumsPage = React.lazy(
  () => import('../../Pages/AllAlbumsPage/AlbumsPage')
)
const AlbumPage = React.lazy(() => import('../../Pages/AlbumPage/AlbumPage'))
const TimelinePage = React.lazy(
  () => import('../../Pages/TimelinePage/TimelinePage')
)
const PlacesPage = React.lazy(() => import('../../Pages/PlacesPage/PlacesPage'))

const LoginPage = React.lazy(() => import('../../Pages/LoginPage/LoginPage'))
const InitialSetupPage = React.lazy(
  () => import('../../Pages/LoginPage/InitialSetupPage')
)

const SharePageTokenRoute = React.lazy(() =>
  import('../../Pages/SharePage/SharePage').then(x => ({
    default: x.TokenRoute,
  }))
)

const TrashPage = React.lazy(() => import('../../Pages/TrashPage/TrashPage'))
const SharedPage = (name: string) =>
  React.lazy(() =>
    import('../../Pages/SharedPage/SharedPage').then(module => ({
      default: module[name as keyof typeof module] as React.ComponentType,
    }))
  )
const SharedWithMePage = SharedPage('SharedWithMePage')
const SharedByMePage = SharedPage('SharedByMePage')
const SharedByMeRecipientPage = SharedPage('SharedByMeRecipientPage')
const UploadPage = React.lazy(() => import('../../Pages/UploadPage/UploadPage'))
const FoldersPage = React.lazy(
  () => import('../../Pages/FoldersPage/FoldersPage')
)
const DuplicatesPage = React.lazy(
  () => import('../../Pages/DuplicatesPage/DuplicatesPage')
)

const SettingsPage = React.lazy(
  () => import('../../Pages/SettingsPage/SettingsPage')
)

const PeoplePage = React.lazy(() =>
  import('../../Pages/PeoplePage/PeoplePage').then(x => ({
    default: x.PeoplePage,
  }))
)

const PersonPage = React.lazy(() =>
  import('../../Pages/PeoplePage/PeoplePage').then(x => ({
    default: x.PersonPage,
  }))
)

const FaceClustersPage = React.lazy(
  () => import('../../Pages/PeoplePage/FaceClusters/FaceClustersPage')
)
const PublishPersonPage = React.lazy(
  () => import('../../Pages/PeoplePage/PublishPerson/PublishPersonPage')
)
const FaceReviewPage = React.lazy(
  () => import('../../Pages/PeoplePage/FaceReview/FaceReviewPage')
)

const PersonViewPage = React.lazy(
  () => import('../../Pages/PersonViewPage/PersonViewPage')
)

const PersonCollectionPage = React.lazy(
  () => import('../../Pages/PersonCollectionPage/PersonCollectionPage')
)

const TagPage = React.lazy(() => import('../../Pages/TagPage/TagPage'))
const TagsPage = React.lazy(() => import('../../Pages/TagsPage/TagsPage'))

const Routes = () => {
  const { t } = useTranslation()
  const navigate = useNavigate()

  const authorized = (element: React.ReactNode) => (
    <AuthorizedRoute>{element}</AuthorizedRoute>
  )

  const routes = useRoutes([
    {
      index: true,
      element: <IndexPage />,
    },
    {
      path: '/login',
      element: <LoginPage />,
    },
    {
      path: '/logout',
      element: <LogoutPage navigate={navigate} />,
    },
    {
      path: '/initialSetup',
      element: <InitialSetupPage />,
    },
    {
      path: '/share/:token/*',
      element: <SharePageTokenRoute />,
    },
    {
      path: '/albums',
      element: authorized(<AlbumsPage />),
    },
    {
      path: '/album/:id',
      element: authorized(<AlbumPage />),
    },
    {
      path: '/timeline',
      element: authorized(<TimelinePage />),
    },
    {
      path: '/places',
      element: authorized(<PlacesPage />),
    },
    {
      path: '/settings',
      element: authorized(<SettingsPage />),
    },
    {
      path: '/trash',
      element: authorized(<TrashPage />),
    },
    {
      path: '/shared',
      element: authorized(<SharedWithMePage />),
    },
    {
      path: '/shared-by-me',
      element: authorized(<SharedByMePage />),
    },
    {
      path: '/shared-by-me/:kind/:id',
      element: authorized(<SharedByMeRecipientPage />),
    },
    {
      path: '/folders',
      element: authorized(<FoldersPage />),
    },
    {
      path: '/duplicates',
      element: authorized(<DuplicatesPage />),
    },
    {
      path: '/upload',
      element: authorized(<UploadPage />),
    },
    {
      path: '/people',
      element: authorized(<Outlet />),
      children: [
        {
          path: ':person',
          element: <PersonPage />,
        },
        {
          path: 'clusters',
          element: <FaceClustersPage />,
        },
        {
          path: ':person/review',
          element: <FaceReviewPage />,
        },
        {
          path: ':person/publish/:group',
          element: <PublishPersonPage />,
        },
        {
          index: true,
          element: <PeoplePage />,
        },
      ],
    },
    {
      path: '/person-views/:id',
      element: authorized(<PersonViewPage />),
    },
    {
      path: '/person-collections/:id',
      element: authorized(<PersonCollectionPage />),
    },
    {
      path: '/tag/:name',
      element: authorized(<TagPage />),
    },
    {
      path: '/tags',
      element: authorized(<TagsPage />),
    },
    {
      // for backwards-compatibility
      path: '/photos',
      element: <Navigate to="/timeline" />,
    },
    {
      path: '*',
      element: <NotFoundPage t={t} />,
    },
  ])

  return (
    <React.Suspense
      fallback={
        <Layout title={t('general.loading.page', 'Loading page')}>
          <Loader message={t('general.loading.page', 'Loading page')} active />
        </Layout>
      }
    >
      {routes}
    </React.Suspense>
  )
}

const IndexPage = () => {
  const token = authToken()

  const dest = token ? '/timeline' : '/login'

  return <Navigate to={dest} />
}

export const NotFoundPage = ({ t }: { t: TFunction }) => {
  return <div>{t('routes.page_not_found', 'Page not found')}</div>
}

const LogoutPage = ({ navigate }: { navigate: NavigateFunction }) => {
  clearTokenCookie()
  navigate('/')
  return null
}

export default Routes
