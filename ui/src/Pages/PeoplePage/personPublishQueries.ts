import { gql } from '@apollo/client'

export const PUBLISH_PLAN_QUERY = gql`
  query personPublishPlan($person: ID!, $target: ID!) {
    personPublishPlan(faceGroupId: $person, targetFaceGroupId: $target) {
      groupName
      folder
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
    source: faceGroup(id: $person) {
      id
      label
    }
    target: faceGroup(id: $target) {
      id
      label
      ownerGroupName
    }
  }
`

export const PUBLISH_PERSON_MEDIA_MUTATION = gql`
  mutation publishPersonMedia($person: ID!, $target: ID!, $mediaIds: [ID!]!) {
    publishPersonMedia(
      faceGroupId: $person
      targetFaceGroupId: $target
      mediaIds: $mediaIds
    ) {
      moved
      failed
      faceGroup {
        id
      }
    }
  }
`

export const LINK_FACE_GROUPS_MUTATION = gql`
  mutation linkFaceGroups($primary: ID!, $ids: [ID!]!) {
    linkFaceGroups(primaryFaceGroupId: $primary, faceGroupIds: $ids) {
      id
      label
      imageFaceCount
    }
  }
`

export const UNLINK_FACE_GROUP_MUTATION = gql`
  mutation unlinkFaceGroup($id: ID!) {
    unlinkFaceGroup(faceGroupId: $id) {
      id
    }
  }
`

export const PERSON_LINKS_QUERY = gql`
  query personLinks($id: ID!) {
    faceGroup(id: $id) {
      id
      linkedFaceGroups {
        id
        label
        ownerGroupName
        imageFaceCount
      }
      linkedTo {
        id
        label
        ownerGroupName
      }
    }
  }
`
