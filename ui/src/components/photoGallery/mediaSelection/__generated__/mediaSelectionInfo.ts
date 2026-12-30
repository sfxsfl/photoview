/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: mediaSelectionInfo
// ====================================================

export interface mediaSelectionInfo_mediaSelectionInfo_tags {
  __typename: 'TagCount'
  name: string
  count: number
  /**
   * For marked photos: the user may take it away from some of them, their own and for admins those read from the files
   */
  canRemove: boolean
}

export interface mediaSelectionInfo_mediaSelectionInfo {
  __typename: 'MediaSelectionInfo'
  /**
   * How many of the marked media the user can see; the others are left out
   */
  count: number
  /**
   * Move the files into another folder: admins anywhere, others in their own folders
   */
  canMove: boolean
  /**
   * Share with groups or users: the owners of the folders and admins
   */
  canShare: boolean
  /**
   * Move to the trash: admins, in folders they own
   */
  canTrash: boolean
  /**
   * Restore from the trash: admins, in folders they own
   */
  canRestore: boolean
  /**
   * Add and remove tags: the owners of the folders and admins
   */
  canTag: boolean
  /**
   * The tags of the media the user can see, with how many of them have each
   */
  tags: mediaSelectionInfo_mediaSelectionInfo_tags[]
}

export interface mediaSelectionInfo {
  /**
   * What the logged in user may do with all of the given media
   */
  mediaSelectionInfo: mediaSelectionInfo_mediaSelectionInfo
}

export interface mediaSelectionInfoVariables {
  mediaIds: string[]
}
