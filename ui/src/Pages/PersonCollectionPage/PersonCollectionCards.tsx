import React from 'react'
import { useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import OwnerGroupBadge from '../PeoplePage/OwnerGroupBadge'
import { PERSON_COLLECTIONS_QUERY } from './personCollectionQueries'
import { personCollections } from './__generated__/personCollections'

/** The groups of people the user sees, as circles above the people. */
const PersonCollectionCards = () => {
  const { t } = useTranslation()
  const { data } = useQuery<personCollections>(PERSON_COLLECTIONS_QUERY)
  const collections = data?.myPersonCollections ?? []
  if (collections.length === 0) return null

  return (
    <section className="mb-4" data-testid="person-collections">
      <h2 className="text-lg font-semibold mx-3">
        {t('person_collection.list.title', 'Groups of people')}
      </h2>
      <div className="flex flex-wrap">
        {collections.map(c => (
          <div key={c.id} className="m-3 w-[150px]">
            <Link to={`/person-collections/${c.id}`} className="block">
              <div className="w-[150px] h-[150px] rounded-full overflow-hidden bg-gray-100 dark:bg-dark-bg2 ring-4 ring-[#fbcd78]/60">
                {c.coverMedia?.thumbnail && (
                  <img
                    src={c.coverMedia.thumbnail.url}
                    alt={c.name}
                    className="w-full h-full object-cover"
                  />
                )}
              </div>
            </Link>
            <Link
              to={`/person-collections/${c.id}`}
              className="block text-center w-full mt-3 whitespace-nowrap overflow-hidden text-ellipsis hover:text-[#2683ca]"
              title={c.name}
            >
              <span className="bg-gray-100 text-gray-900 dark:bg-gray-400 dark:text-black text-sm px-1 mr-2 rounded-md">
                {c.mediaCount}
              </span>
              {c.name}
              {c.ownerGroupName && <OwnerGroupBadge name={c.ownerGroupName} />}
            </Link>
          </div>
        ))}
      </div>
      <h2 className="text-lg font-semibold mx-3 mt-4">
        {t('person_collection.list.people', 'People')}
      </h2>
    </section>
  )
}

export default PersonCollectionCards
