/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: trashSelection
// ====================================================

export interface trashSelection_trashMedia {
  __typename: "Media";
  id: string;
  trashed: boolean;
}

export interface trashSelection {
  trashMedia: trashSelection_trashMedia[];
}

export interface trashSelectionVariables {
  mediaIds: string[];
}
