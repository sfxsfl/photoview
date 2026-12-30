import React from 'react'
import { gql, useQuery } from '@apollo/client'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { Button } from '../../../primitives/form/Input'
import {
  personShareGroups,
  personShareGroupsVariables,
} from '../__generated__/personShareGroups'

export const PERSON_SHARE_GROUPS_QUERY = gql`
  query personShareGroups($id: ID!) {
    faceGroup(id: $id) {
      id
      shareGroups {
        id
        name
      }
    }
  }
`

/**
 * A button per group the user may share their own photos of the person with:
 * it opens the page to choose the photos that move into the group's Public
 * folder.
 */
const SharePersonButtons = ({ faceGroupID }: { faceGroupID: string }) => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { data } = useQuery<personShareGroups, personShareGroupsVariables>(
    PERSON_SHARE_GROUPS_QUERY,
    { variables: { id: faceGroupID }, fetchPolicy: 'cache-and-network' }
  )
  const groups = data?.faceGroup.shareGroups ?? []

  return (
    <>
      {groups.map(group => (
        <li key={group.id}>
          <Button
            className="px-3"
            data-testid="share-person"
            title={t(
              'people_page.publish.button_hint',
              'Move your own photos of this person into the Public folder of {{group}}, so that all its members see them',
              { group: group.name }
            )}
            onClick={() =>
              navigate(`/people/${faceGroupID}/publish/${group.id}`)
            }
          >
            {t('people_page.publish.button', 'Share my photos with {{group}}', {
              group: group.name,
            })}
          </Button>
        </li>
      ))}
    </>
  )
}

export default SharePersonButtons
