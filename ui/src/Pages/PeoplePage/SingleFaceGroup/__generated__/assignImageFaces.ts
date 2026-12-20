/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: assignImageFaces
// ====================================================

export interface assignImageFaces_assignImageFaces_faceGroup {
  __typename: "FaceGroup";
  id: string;
  /**
   * The name of the person
   */
  label: string | null;
}

export interface assignImageFaces_assignImageFaces {
  __typename: "AssignImageFacesResult";
  /**
   * The person the faces now belong to
   */
  faceGroup: assignImageFaces_assignImageFaces_faceGroup;
  /**
   * How many faces were moved
   */
  moved: number;
  /**
   * How many faces were left where they were, because the person already has a face on that photo
   */
  skipped: number;
}

export interface assignImageFaces {
  /**
   * Give wrongly recognized faces the right name: move them to the person faceGroupID,
   * or to a new person called label when faceGroupID is not given
   */
  assignImageFaces: assignImageFaces_assignImageFaces;
}

export interface assignImageFacesVariables {
  imageFaceIDs: string[];
  faceGroupID?: string | null;
  label?: string | null;
}
