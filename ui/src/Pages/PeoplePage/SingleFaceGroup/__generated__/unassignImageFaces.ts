/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: unassignImageFaces
// ====================================================

export interface unassignImageFaces {
  /**
   * Remove wrongly recognized faces from their person: every face becomes an unlabeled person of its own. Returns how many faces were removed
   */
  unassignImageFaces: number;
}

export interface unassignImageFacesVariables {
  imageFaceIDs: string[];
}
