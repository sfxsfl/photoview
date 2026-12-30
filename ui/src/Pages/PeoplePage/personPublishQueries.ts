import { gql } from '@apollo/client'

export const PUBLISH_PLAN_QUERY = gql`
  query personPublishPlan($person: ID!, $group: ID!) {
    personPublishPlan(faceGroupId: $person, userGroupId: $group) {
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
  }
`

export const PUBLISH_PERSON_MEDIA_MUTATION = gql`
  mutation publishPersonMedia($person: ID!, $group: ID!, $mediaIds: [ID!]!) {
    publishPersonMedia(
      faceGroupId: $person
      userGroupId: $group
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
