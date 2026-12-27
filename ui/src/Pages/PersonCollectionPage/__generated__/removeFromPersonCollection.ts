/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: removeFromPersonCollection
// ====================================================

export interface removeFromPersonCollection_removeFromPersonCollection_persons {
  __typename: "FaceGroup";
  id: string;
  label: string | null;
}

export interface removeFromPersonCollection_removeFromPersonCollection {
  __typename: "PersonCollection";
  id: string;
  name: string;
  persons: removeFromPersonCollection_removeFromPersonCollection_persons[];
  addedMediaIds: string[];
}

export interface removeFromPersonCollection {
  removeFromPersonCollection: removeFromPersonCollection_removeFromPersonCollection;
}

export interface removeFromPersonCollectionVariables {
  id: string;
  personIds: string[];
  mediaIds: string[];
}
