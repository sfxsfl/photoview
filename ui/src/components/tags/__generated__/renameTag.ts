/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: renameTag
// ====================================================

export interface renameTag {
  /**
   * Give the user's tag a new name on all photos, also for the groups it is shared with. Returns on how many photos it was renamed
   */
  renameTag: number
}

export interface renameTagVariables {
  tag: string
  name: string
}
