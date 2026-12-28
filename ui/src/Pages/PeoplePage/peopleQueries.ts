import { gql } from '@apollo/client'

export const SET_FACE_GROUPS_HIDDEN_MUTATION = gql`
  mutation setFaceGroupsHidden($ids: [ID!]!, $hidden: Boolean!) {
    setFaceGroupsHidden(faceGroupIDs: $ids, hidden: $hidden)
  }
`

export const FACE_GROUP_OWNERS_QUERY = gql`
  query faceGroupOwners {
    myFaceGroupOwners {
      id
      name
    }
  }
`

export const MERGE_SELECTED_PEOPLE_MUTATION = gql`
  mutation mergeSelectedPeople($destID: ID!, $srcIDs: [ID!]!) {
    combineFaceGroups(
      destinationFaceGroupID: $destID
      sourceFaceGroupIDs: $srcIDs
    ) {
      id
      label
      imageFaceCount
    }
  }
`
