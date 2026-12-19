import React from 'react'
import { gql, useQuery } from '@apollo/client'
import { NavLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { headerUser } from './__generated__/headerUser'

export const HEADER_USER_QUERY = gql`
  query headerUser {
    myUser {
      id
      username
    }
  }
`

/** The signed-in user's name and a shortcut to the settings, shown in the header. */
const HeaderUser = () => {
  const { t } = useTranslation()
  const { data } = useQuery<headerUser>(HEADER_USER_QUERY)
  const username = data?.myUser.username

  return (
    <div className="flex items-center flex-shrink-0 ml-3 lg:ml-4 gap-2">
      {username && (
        <span
          className="hidden sm:block text-sm font-semibold text-gray-700 dark:text-gray-200 max-w-[10rem] truncate"
          title={username}
        >
          {username}
        </span>
      )}
      <NavLink
        to="/settings"
        title={t('sidemenu.settings', 'Settings')}
        aria-label={t('sidemenu.settings', 'Settings')}
        className={({ isActive }) =>
          `p-2 rounded-full text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-dark-bg2 outline-none focus:ring-2 focus:ring-blue-400 ${
            isActive ? 'bg-gray-100 dark:bg-dark-bg2' : ''
          }`
        }
      >
        <svg
          viewBox="0 0 24 24"
          className="w-6 h-6"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M10.33 4.32c.43-1.76 2.93-1.76 3.35 0a1.72 1.72 0 0 0 2.57 1.07c1.54-.94 3.31.83 2.37 2.37a1.72 1.72 0 0 0 1.06 2.57c1.76.43 1.76 2.93 0 3.35a1.72 1.72 0 0 0-1.07 2.57c.94 1.54-.83 3.31-2.37 2.37a1.72 1.72 0 0 0-2.57 1.06c-.43 1.76-2.93 1.76-3.35 0a1.72 1.72 0 0 0-2.57-1.07c-1.54.94-3.31-.83-2.37-2.37a1.72 1.72 0 0 0-1.06-2.57c-1.76-.43-1.76-2.93 0-3.35a1.72 1.72 0 0 0 1.07-2.57c-.94-1.54.83-3.31 2.37-2.37 1 .61 2.3.07 2.57-1.06z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      </NavLink>
    </div>
  )
}

export default HeaderUser
