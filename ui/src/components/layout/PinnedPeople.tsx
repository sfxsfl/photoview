import React from 'react'
import { NavLink } from 'react-router-dom'
import { gql, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import { tailwindClassNames } from '../../helpers/utils'
import FaceCircleImage from '../../Pages/PeoplePage/FaceCircleImage'
import { pinnedFaces } from './__generated__/pinnedFaces'

export const PINNED_FACES_QUERY = gql`
  query pinnedFaces {
    myPinnedFaceGroups {
      id
      label
      imageFaces(paginate: { limit: 1 }) {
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
`

/** The people the user pinned, as quick links in the side menu (desktop only). */
const PinnedPeople = ({ separator }: { separator: React.ReactNode }) => {
  const { t } = useTranslation()
  const { data } = useQuery<pinnedFaces>(PINNED_FACES_QUERY)

  const people = data?.myPinnedFaceGroups ?? []
  if (people.length === 0) return null

  return (
    <>
      {separator}
      {people.map(person => (
        <NavLink
          key={person.id}
          to={`/people/${person.id}`}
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
            <div className="w-8 h-8 shrink-0">
              {person.imageFaces[0] ? (
                <FaceCircleImage
                  imageFace={person.imageFaces[0]}
                  selectable={false}
                  size="32px"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-[#fbcd78]" />
              )}
            </div>
            <span className="ml-2 truncate">
              {person.label ??
                t('people_page.face_group.unlabeled', 'Unlabeled')}
            </span>
          </li>
        </NavLink>
      ))}
    </>
  )
}

export default PinnedPeople
