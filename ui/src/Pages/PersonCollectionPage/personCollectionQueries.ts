import { gql } from '@apollo/client'

export const PERSON_COLLECTIONS_QUERY = gql`
  query personCollections {
    myPersonCollections {
      id
      name
      ownerGroupName
      mediaCount
      coverMedia {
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
`

export const PERSON_COLLECTION_QUERY = gql`
  query personCollection(
    $id: ID!
    $limit: Int!
    $offset: Int!
    $order: PhotoOrder
    $seed: Int
    $year: Int
  ) {
    personCollection(id: $id) {
      id
      name
      ownerGroupName
      years
      mediaCount
      addedMediaIds
      persons {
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

const COLLECTION_FIELDS = `
  id
  name
  persons {
    id
    label
  }
  addedMediaIds
`

export const CREATE_PERSON_COLLECTION_MUTATION = gql`
  mutation createPersonCollection(
    $name: String!
    $personIds: [ID!]!
    $mediaIds: [ID!]!
  ) {
    createPersonCollection(
      name: $name
      personIds: $personIds
      mediaIds: $mediaIds
    ) {
      ${COLLECTION_FIELDS}
    }
  }
`

export const RENAME_PERSON_COLLECTION_MUTATION = gql`
  mutation renamePersonCollection($id: ID!, $name: String!) {
    renamePersonCollection(id: $id, name: $name) {
      id
      name
    }
  }
`

export const ADD_TO_PERSON_COLLECTION_MUTATION = gql`
  mutation addToPersonCollection(
    $id: ID!
    $personIds: [ID!]!
    $mediaIds: [ID!]!
  ) {
    addToPersonCollection(id: $id, personIds: $personIds, mediaIds: $mediaIds) {
      ${COLLECTION_FIELDS}
    }
  }
`

export const REMOVE_FROM_PERSON_COLLECTION_MUTATION = gql`
  mutation removeFromPersonCollection(
    $id: ID!
    $personIds: [ID!]!
    $mediaIds: [ID!]!
  ) {
    removeFromPersonCollection(
      id: $id
      personIds: $personIds
      mediaIds: $mediaIds
    ) {
      ${COLLECTION_FIELDS}
    }
  }
`

export const DELETE_PERSON_COLLECTION_MUTATION = gql`
  mutation deletePersonCollection($id: ID!) {
    deletePersonCollection(id: $id)
  }
`

/** the queries that show collections, to load again after a change */
export const PERSON_COLLECTION_REFETCH = [
  'personCollections',
  'personCollection',
  'sidebarMediaQuery',
]
