/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: personCollections
// ====================================================

export interface personCollections_myPersonCollections_coverMedia_thumbnail {
  __typename: "MediaURL";
  url: string;
  width: number;
  height: number;
}

export interface personCollections_myPersonCollections_coverMedia {
  __typename: "Media";
  id: string;
  title: string;
  thumbnail: personCollections_myPersonCollections_coverMedia_thumbnail | null;
}

export interface personCollections_myPersonCollections {
  __typename: "PersonCollection";
  id: string;
  name: string;
  /**
   * The name of the group the collection belongs to; null for one of the user's own photos
   */
  ownerGroupName: string | null;
  /**
   * The number of its photos the user sees
   */
  mediaCount: number;
  /**
   * Its newest photo, to show the collection
   */
  coverMedia: personCollections_myPersonCollections_coverMedia | null;
}

export interface personCollections {
  /**
   * The groups of people the logged in user sees, by name
   */
  myPersonCollections: personCollections_myPersonCollections[];
}
