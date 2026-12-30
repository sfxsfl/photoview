/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: deleteTag
// ====================================================

export interface deleteTag {
  /**
   * Delete the user's tag from all photos; admins also the one read from the files, which
   * is then not read again. Tags of others stay; photos and files stay as they are.
   * Returns from how many photos it was taken
   */
  deleteTag: number
}

export interface deleteTagVariables {
  tag: string
}
