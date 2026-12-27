/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: addToPersonCollection
// ====================================================

export interface addToPersonCollection_addToPersonCollection_persons {
  __typename: "FaceGroup";
  id: string;
  label: string | null;
}

export interface addToPersonCollection_addToPersonCollection {
  __typename: "PersonCollection";
  id: string;
  name: string;
  persons: addToPersonCollection_addToPersonCollection_persons[];
  addedMediaIds: string[];
}

export interface addToPersonCollection {
  addToPersonCollection: addToPersonCollection_addToPersonCollection;
}

export interface addToPersonCollectionVariables {
  id: string;
  personIds: string[];
  mediaIds: string[];
}
