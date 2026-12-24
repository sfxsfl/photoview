import { gql } from '@apollo/client'

export const PERSON_VIEWS_QUERY = gql`
  query personViews {
    myPersonViews {
      id
      name
    }
  }
`

export const PERSON_VIEW_QUERY = gql`
  query personView(
    $id: ID!
    $limit: Int!
    $offset: Int!
    $order: PhotoOrder
    $seed: Int
    $year: Int
  ) {
    personView(id: $id) {
      id
      name
      years
      includePersons {
        id
        label
      }
      excludePersons {
        id
        label
      }
      media(
        paginate: { limit: $limit, offset: $offset }
        order: $order
        seed: $seed
        year: $year
      ) {
        id
        type
        date
        title
        blurhash
        thumbnail {
          url
          width
          height
        }
        highRes {
          url
        }
        videoWeb {
          url
        }
        favorite
      }
    }
  }
`

export const SAVE_PERSON_VIEW_MUTATION = gql`
  mutation savePersonView(
    $id: ID
    $name: String!
    $includePersonIds: [ID!]!
    $excludePersonIds: [ID!]!
  ) {
    savePersonView(
      id: $id
      name: $name
      includePersonIds: $includePersonIds
      excludePersonIds: $excludePersonIds
    ) {
      id
      name
      includePersons {
        id
        label
      }
      excludePersons {
        id
        label
      }
    }
  }
`

export const DELETE_PERSON_VIEW_MUTATION = gql`
  mutation deletePersonView($id: ID!) {
    deletePersonView(id: $id)
  }
`
