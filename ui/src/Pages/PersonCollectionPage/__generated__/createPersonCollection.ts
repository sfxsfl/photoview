/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: createPersonCollection
// ====================================================

export interface createPersonCollection_createPersonCollection_persons {
  __typename: "FaceGroup";
  id: string;
  label: string | null;
}

export interface createPersonCollection_createPersonCollection {
  __typename: "PersonCollection";
  id: string;
  name: string;
  persons: createPersonCollection_createPersonCollection_persons[];
  addedMediaIds: string[];
}

export interface createPersonCollection {
  createPersonCollection: createPersonCollection_createPersonCollection;
}

export interface createPersonCollectionVariables {
  name: string;
  personIds: string[];
  mediaIds: string[];
}
