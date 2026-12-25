import { gql } from '@apollo/client'

export const TAG_SUGGESTIONS_QUERY = gql`
  query tagSuggestions($text: String, $limit: Int) {
    tagSuggestions(text: $text, limit: $limit) {
      name
      count
    }
  }
`

export const ADD_MEDIA_TAGS_MUTATION = gql`
  mutation addMediaTags($mediaIds: [ID!]!, $tags: [String!]!) {
    addMediaTags(mediaIds: $mediaIds, tags: $tags) {
      id
      tags
    }
  }
`

export const REMOVE_MEDIA_TAG_MUTATION = gql`
  mutation removeMediaTag($mediaIds: [ID!]!, $tag: String!) {
    removeMediaTag(mediaIds: $mediaIds, tag: $tag) {
      id
      tags
    }
  }
`

export const MEDIA_TAGS_QUERY = gql`
  query mediaTags($id: ID!) {
    media(id: $id) {
      id
      tags
      canEditTags
    }
  }
`

export const MEDIA_FOLDER_QUERY = gql`
  query mediaFolder($id: ID!) {
    media(id: $id) {
      id
      folderAlbumId
    }
  }
`
