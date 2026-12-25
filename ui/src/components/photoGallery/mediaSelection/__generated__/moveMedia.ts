/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: moveMedia
// ====================================================

export interface moveMedia_moveMedia_moved {
  __typename: "Media";
  id: string;
}

export interface moveMedia_moveMedia {
  __typename: "MoveMediaResult";
  /**
   * The media now in the target folder
   */
  moved: moveMedia_moveMedia_moved[];
  /**
   * How many of them got a new file name, because the name was taken in the target folder
   */
  renamed: number;
  /**
   * Why media could not be moved; moving stops at the first of them
   */
  failed: string[];
  /**
   * How many photos are searched for faces in the background, coming from a folder without face recognition
   */
  facesToDetect: number;
}

export interface moveMedia {
  /**
   * Move the files of the given media on disk into the folder of the album, with
   * their RAW/JPG counterparts and sidecar files. Files are never overwritten: a
   * taken name gets a number. Faces, favorites and shares stay with the media.
   */
  moveMedia: moveMedia_moveMedia;
}

export interface moveMediaVariables {
  mediaIds: string[];
  albumId: string;
}
