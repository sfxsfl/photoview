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
      tagInfos {
        name
        own
        fromFile
        canRemove
      }
    }
  }
`

export const REMOVE_MEDIA_TAG_MUTATION = gql`
  mutation removeMediaTag($mediaIds: [ID!]!, $tag: String!) {
    removeMediaTag(mediaIds: $mediaIds, tag: $tag) {
      id
      tags
      tagInfos {
        name
        own
        fromFile
        canRemove
      }
    }
  }
`

export const MEDIA_TAGS_QUERY = gql`
  query mediaTags($id: ID!) {
    media(id: $id) {
      id
      tags
      tagInfos {
        name
        own
        fromFile
        canRemove
      }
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

/** A tag on the tags page */
export const TAG_INFO_FRAGMENT = gql`
  fragment TagInfoFields on TagInfo {
    name
    count
    own
    fromFile
    canShare
    canDelete
    sharedBy
    sharedWith {
      id
      name
    }
    sharedWithUsers {
      id
      username
    }
  }
`

export const MY_TAGS_QUERY = gql`
  ${TAG_INFO_FRAGMENT}
  query myTags {
    myTags {
      ...TagInfoFields
    }
  }
`

export const RECENT_TAGS_QUERY = gql`
  ${TAG_INFO_FRAGMENT}
  query recentTags($limit: Int) {
    recentTags(limit: $limit) {
      ...TagInfoFields
    }
  }
`

export const MY_USER_GROUPS_QUERY = gql`
  query myUserGroups {
    myUserGroups {
      id
      name
    }
  }
`

export const SHARE_TAG_MUTATION = gql`
  ${TAG_INFO_FRAGMENT}
  mutation shareTag(
    $tag: String!
    $userGroupId: ID
    $userId: ID
    $shared: Boolean!
  ) {
    shareTag(
      tag: $tag
      userGroupId: $userGroupId
      userId: $userId
      shared: $shared
    ) {
      ...TagInfoFields
    }
  }
`

export const DELETE_TAG_MUTATION = gql`
  mutation deleteTag($tag: String!) {
    deleteTag(tag: $tag)
  }
`

export const RENAME_TAG_MUTATION = gql`
  mutation renameTag($tag: String!, $name: String!) {
    renameTag(tag: $tag, name: $name)
  }
`

export const TAG_SHARE_TARGETS_QUERY = gql`
  query tagShareTargets($tag: String!) {
    tagShareTargets(tag: $tag) {
      group {
        id
        name
      }
      user {
        id
        username
      }
      shared
      photos
      visiblePhotos
      addablePhotos
      hiddenPhotos
    }
  }
`

export const MY_TAG_SHARES_QUERY = gql`
  query myTagShares {
    myTagShares {
      id
      tag
      group {
        id
        name
      }
      user {
        id
        username
      }
      photos
      visiblePhotos
      thumbnail {
        id
        thumbnail {
          url
        }
      }
    }
  }
`
