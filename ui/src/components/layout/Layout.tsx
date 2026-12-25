import { gql } from '@apollo/client'
import React, { useContext } from 'react'
import { Helmet } from 'react-helmet'
import Header from '../header/Header'
import { Authorized } from '../routes/AuthorizedRoute'
import { Sidebar, SidebarContext } from '../sidebar/Sidebar'
import MainMenu from './MainMenu'
import UploadDock from '../upload/UploadDock'
import { useInRouterContext, useLocation } from 'react-router-dom'
import { MediaSelectionProvider } from '../photoGallery/mediaSelection/MediaSelectionContext'
import SelectionBar from '../photoGallery/mediaSelection/SelectionBar'

export const ADMIN_QUERY = gql`
  query adminQuery {
    myUser {
      admin
    }
  }
`

type LayoutProps = {
  children: React.ReactNode
  title: string
}

/** Lets the user mark photos; they are forgotten on another page */
const PageSelection = ({ children }: { children: React.ReactNode }) => {
  const location = useLocation()
  return (
    <MediaSelectionProvider key={location.pathname}>
      <SelectionBar />
      {children}
    </MediaSelectionProvider>
  )
}

const Layout = ({ children, title, ...otherProps }: LayoutProps) => {
  const { pinned, content: sidebarContent } = useContext(SidebarContext)
  const inRouter = useInRouterContext()

  return (
    <>
      <Helmet>
        <title>{title ? `${title} - Photoview` : `Photoview`}</title>
      </Helmet>
      <div className="relative" {...otherProps} data-testid="Layout">
        <Header />
        <div className="">
          <Authorized>
            <>
              <MainMenu />
              <UploadDock />
            </>
          </Authorized>
          <div
            className={`mx-3 my-3 lg:mt-5 lg:mr-8 lg:ml-[292px] ${
              pinned && sidebarContent ? 'lg:pr-[420px]' : ''
            }`}
            id="layout-content"
          >
            {inRouter ? (
              <PageSelection>{children}</PageSelection>
            ) : (
              <MediaSelectionProvider>
                <SelectionBar />
                {children}
              </MediaSelectionProvider>
            )}
          </div>
        </div>
        <Sidebar />
      </div>
    </>
  )
}

export default Layout
