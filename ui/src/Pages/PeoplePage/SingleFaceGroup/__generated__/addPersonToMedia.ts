/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: addPersonToMedia
// ====================================================

export interface addPersonToMedia_addPersonToMedia {
  __typename: 'FaceGroup'
  id: string
  /**
   * The name of the person
   */
  label: string | null
}

export interface addPersonToMedia {
  /**
   * Add a person to a photo by the name only, e.g. one face detection did not find:
   * the known person faceGroupID, or the person called label (a new one when there is none)
   */
  addPersonToMedia: addPersonToMedia_addPersonToMedia
}

export interface addPersonToMediaVariables {
  mediaID: string
  faceGroupID?: string | null
  label?: string | null
}
