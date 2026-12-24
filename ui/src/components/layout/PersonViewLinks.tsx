import React from 'react'
import { NavLink } from 'react-router-dom'
import { useQuery } from '@apollo/client'
import { tailwindClassNames } from '../../helpers/utils'
import { PERSON_VIEWS_QUERY } from '../../Pages/PersonViewPage/personViewQueries'
import { personViews } from '../../Pages/PersonViewPage/__generated__/personViews'

/** The user's views of people, as quick links in the side menu (desktop only). */
const PersonViewLinks = ({ separator }: { separator: React.ReactNode }) => {
  const { data } = useQuery<personViews>(PERSON_VIEWS_QUERY)

  const views = data?.myPersonViews ?? []
  if (views.length === 0) return null

  return (
    <>
      {separator}
      {views.map(view => (
        <NavLink
          key={view.id}
          to={`/person-views/${view.id}`}
          data-testid="person-view-link"
          className={({ isActive }) =>
            tailwindClassNames(
              'hidden lg:block rounded-lg my-2 outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-dark-bg focus:ring-yellow-100 dark:focus:ring-[#8f8c36]',
              {
                'ring-4 ring-[#fff7e4] bg-[#fff7e4] dark:ring-[#1a1b13] dark:bg-[#1a1b13]':
                  isActive,
              }
            )
          }
        >
          <li className="flex items-center">
            {/* two overlapping circles: a view of several people */}
            <div className="w-8 h-8 flex-shrink-0 relative" aria-hidden>
              <div className="absolute left-0 top-1.5 w-5 h-5 rounded-full bg-[#fbcd78]" />
              <div className="absolute right-0 top-1.5 w-5 h-5 rounded-full bg-[#f3a35b] opacity-80" />
            </div>
            <span className="ml-2 truncate" title={view.name}>
              {view.name}
            </span>
          </li>
        </NavLink>
      ))}
    </>
  )
}

export default PersonViewLinks
