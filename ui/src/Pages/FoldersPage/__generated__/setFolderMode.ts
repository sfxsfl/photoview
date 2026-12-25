/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { FolderMode } from './../../../__generated__/globalTypes'

// ====================================================
// GraphQL mutation operation: setFolderMode
// ====================================================

export interface setFolderMode_setFolderMode_folder {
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

export interface setFolderMode_setFolderMode {
  __typename: 'FolderModeResult'
  folder: setFolderMode_setFolderMode_folder
  /**
   * A scan was started to find photos coming back into Photoview
   */
  scanStarted: boolean
  /**
   * Photos face recognition searches again, in the background
   */
  facesToDetect: number
}

export interface setFolderMode {
  /**
   * Set what Photoview does with a folder; without mode it does what its parent does
   */
  setFolderMode: setFolderMode_setFolderMode
}

export interface setFolderModeVariables {
  path: string
  mode?: FolderMode | null
}
