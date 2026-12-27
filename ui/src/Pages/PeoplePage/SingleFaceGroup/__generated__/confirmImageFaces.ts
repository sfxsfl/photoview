/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: confirmImageFaces
// ====================================================

export interface confirmImageFaces {
  /**
   * Confirm that face recognition gave the faces the right person: the person is
   * recognized by its confirmed faces. Returns how many were confirmed
   */
  confirmImageFaces: number;
}

export interface confirmImageFacesVariables {
  imageFaceIDs: string[];
}
