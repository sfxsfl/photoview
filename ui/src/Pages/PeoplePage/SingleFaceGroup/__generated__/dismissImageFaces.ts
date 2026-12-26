/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: dismissImageFaces
// ====================================================

export interface dismissImageFaces {
  /**
   * Delete faces that are no faces, e.g. a glass taken for one: face detection does not
   * find them again. A person added by hand is taken off the photo. Returns how many were deleted
   */
  dismissImageFaces: number
}

export interface dismissImageFacesVariables {
  imageFaceIDs: string[]
}
