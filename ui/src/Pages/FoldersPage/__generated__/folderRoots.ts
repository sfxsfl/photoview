/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { FolderMode } from './../../../__generated__/globalTypes'

// ====================================================
// GraphQL query operation: folderRoots
// ====================================================

export interface folderRoots_folderRoots {
  __typename: 'Folder'
  path: string
  name: string
  /**
   * What was set for this folder; null when it does what its parent does
   */
  mode: FolderMode | null
  /**
   * What applies to the folder, inherited from above where not set
   */
  effectiveMode: FolderMode
  hasSubfolders: boolean
  /**
   * The files directly in the folder
   */
  fileCount: number
  /**
   * The album of the folder, when Photoview shows it
   */
  albumId: string | null
  /**
   * Whether the user may change the folder's settings
   */
  canEdit: boolean
  /**
   * The folder holds the folder of a user or a group and can't be excluded
   */
  protected: boolean
}

export interface folderRoots {
  /**
   * The top folders of the user's folder explorer
   */
  folderRoots: folderRoots_folderRoots[]
}
