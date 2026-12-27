/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

import { PhotoOrder, MediaType } from "./../../../__generated__/globalTypes";

// ====================================================
// GraphQL query operation: personCollection
// ====================================================

export interface personCollection_personCollection_persons {
  __typename: "FaceGroup";
  id: string;
  label: string | null;
}

export interface personCollection_personCollection_media_thumbnail {
  __typename: "MediaURL";
  url: string;
  width: number;
  height: number;
}

export interface personCollection_personCollection_media_highRes {
  __typename: "MediaURL";
  url: string;
}

export interface personCollection_personCollection_media_videoWeb {
  __typename: "MediaURL";
  url: string;
}

export interface personCollection_personCollection_media {
  __typename: "Media";
  id: string;
  type: MediaType;
  date: any;
  title: string;
  blurhash: string | null;
  thumbnail: personCollection_personCollection_media_thumbnail | null;
  highRes: personCollection_personCollection_media_highRes | null;
  videoWeb: personCollection_personCollection_media_videoWeb | null;
  favorite: boolean;
}

export interface personCollection_personCollection {
  __typename: "PersonCollection";
  id: string;
  name: string;
  ownerGroupName: string | null;
  years: number[];
  mediaCount: number;
  addedMediaIds: string[];
  persons: personCollection_personCollection_persons[];
  media: personCollection_personCollection_media[];
}

export interface personCollection {
  /**
   * One of the groups of people the user sees
   */
  personCollection: personCollection_personCollection;
}

export interface personCollectionVariables {
  id: string;
  limit: number;
  offset: number;
  order?: PhotoOrder | null;
  seed?: number | null;
  year?: number | null;
}
