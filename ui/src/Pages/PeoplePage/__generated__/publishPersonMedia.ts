/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: publishPersonMedia
// ====================================================

export interface publishPersonMedia_publishPersonMedia_faceGroup {
  __typename: "FaceGroup";
  id: string;
}

export interface publishPersonMedia_publishPersonMedia {
  __typename: "PublishResult";
  moved: number;
  failed: string[];
  faceGroup: publishPersonMedia_publishPersonMedia_faceGroup;
}

export interface publishPersonMedia {
  publishPersonMedia: publishPersonMedia_publishPersonMedia;
}

export interface publishPersonMediaVariables {
  person: string;
  target: string;
  mediaIds: string[];
}
