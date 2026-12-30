import { gql } from '@apollo/client'

export const MEDIA_SELECTION_INFO_QUERY = gql`
  query mediaSelectionInfo($mediaIds: [ID!]!) {
    mediaSelectionInfo(mediaIds: $mediaIds) {
      count
      canMove
      canShare
      canTrash
      canRestore
      canTag
      tags {
        name
        count
        canRemove
      }
    }
  }
`

export const FAVORITE_MEDIA_LIST_MUTATION = gql`
  mutation favoriteMediaList($mediaIds: [ID!]!, $favorite: Boolean!) {
    favoriteMediaList(mediaIds: $mediaIds, favorite: $favorite) {
      id
      favorite
    }
  }
`

export const TRASH_SELECTION_MUTATION = gql`
  mutation trashSelection($mediaIds: [ID!]!) {
    trashMedia(mediaIds: $mediaIds) {
      id
      trashed
    }
  }
`

export const RESTORE_MEDIA_MUTATION = gql`
  mutation restoreMedia($mediaIds: [ID!]!) {
    restoreMedia(mediaIds: $mediaIds) {
      id
      trashed
    }
  }
`

export const SHARE_MEDIA_LIST_MUTATION = gql`
  mutation shareMediaListWith($mediaIds: [ID!]!, $groupId: ID, $userId: ID) {
    shareMediaListWith(mediaIds: $mediaIds, groupId: $groupId, userId: $userId)
  }
`

export const MOVE_MEDIA_MUTATION = gql`
  mutation moveMedia($mediaIds: [ID!]!, $albumId: ID!) {
    moveMedia(mediaIds: $mediaIds, albumId: $albumId) {
      moved {
        id
      }
      renamed
      failed
      facesToDetect
    }
  }
`

/** The folders the user may move files into: the same as for uploads */
export const MOVE_TARGET_FOLDERS_QUERY = gql`
  query moveTargetFolders {
    uploadFolders {
      label
      album {
        id
      }
    }
  }
`
