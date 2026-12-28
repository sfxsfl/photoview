/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: mediaPublication
// ====================================================

export interface mediaPublication_media_publication {
  __typename: "MediaPublication";
  ownerName: string;
  originFolder: string | null;
  canUndo: boolean;
}

export interface mediaPublication_media {
  __typename: "Media";
  id: string;
  publication: mediaPublication_media_publication | null;
}

export interface mediaPublication {
  media: mediaPublication_media;
}

export interface mediaPublicationVariables {
  id: string;
}
