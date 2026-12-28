import React from 'react'
import { useMutation, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import OwnerGroupBadge from '../OwnerGroupBadge'
import {
  PERSON_LINKS_QUERY,
  UNLINK_FACE_GROUP_MUTATION,
} from '../personPublishQueries'
import { personLinks, personLinksVariables } from '../__generated__/personLinks'
import {
  unlinkFaceGroup,
  unlinkFaceGroupVariables,
} from '../__generated__/unlinkFaceGroup'

/**
 * The persons the user shows as part of this one, e.g. Stefan of their own
 * photos in Stefan of the family's, with a button to show them apart again.
 */
const PersonLinks = ({ faceGroupID }: { faceGroupID: string }) => {
  const { t } = useTranslation()
  const { data } = useQuery<personLinks, personLinksVariables>(
    PERSON_LINKS_QUERY,
    { variables: { id: faceGroupID } }
  )
  const [unlink, { loading }] = useMutation<
    unlinkFaceGroup,
    unlinkFaceGroupVariables
  >(UNLINK_FACE_GROUP_MUTATION, {
    refetchQueries: ['personLinks', 'singleFaceGroup', 'myFaces'],
  })

  const group = data?.faceGroup
  if (!group || (group.linkedFaceGroups.length === 0 && !group.linkedTo))
    return null
  const unnamed = t('people_page.face_group.unlabeled', 'Unlabeled')

  return (
    <div
      className="mb-4 text-sm text-gray-700 dark:text-gray-300"
      data-testid="person-links"
    >
      {group.linkedTo && (
        <p>
          {t('people_page.link.part_of', 'For you, shown as part of')}{' '}
          <Link className="underline" to={`/people/${group.linkedTo.id}`}>
            {group.linkedTo.label ?? unnamed}
          </Link>
          {group.linkedTo.ownerGroupName && (
            <OwnerGroupBadge name={group.linkedTo.ownerGroupName} />
          )}
        </p>
      )}
      {group.linkedFaceGroups.map(linked => (
        <p key={linked.id} className="flex flex-wrap items-center gap-2">
          <span>
            {t(
              'people_page.link.includes',
              'Includes for you only: {{name}} of your own photos ({{count}})',
              { name: linked.label ?? unnamed, count: linked.imageFaceCount }
            )}
          </span>
          {linked.ownerGroupName && (
            <OwnerGroupBadge name={linked.ownerGroupName} />
          )}
          <button
            type="button"
            className="underline"
            disabled={loading}
            data-testid="person-unlink"
            onClick={() => unlink({ variables: { id: linked.id } })}
          >
            {t('people_page.link.unlink', 'Show apart again')}
          </button>
        </p>
      ))}
    </div>
  )
}

export default PersonLinks
