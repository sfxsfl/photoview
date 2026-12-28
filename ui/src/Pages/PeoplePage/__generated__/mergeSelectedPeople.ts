/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: mergeSelectedPeople
// ====================================================

export interface mergeSelectedPeople_combineFaceGroups {
  __typename: "FaceGroup";
  id: string;
  /**
   * The name of the person
   */
  label: string | null;
  /**
   * The total number of images in this collection
   */
  imageFaceCount: number;
}

export interface mergeSelectedPeople {
  /**
   * Merge two face groups into a single one, all ImageFaces from source will be moved to destination
   */
  combineFaceGroups: mergeSelectedPeople_combineFaceGroups;
}

export interface mergeSelectedPeopleVariables {
  destID: string;
  srcIDs: string[];
}
