/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: faceReview
// ====================================================

export interface faceReview_faceGroup_review_faces_imageFace_rectangle {
  __typename: "FaceRectangle";
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface faceReview_faceGroup_review_faces_imageFace_media_thumbnail {
  __typename: "MediaURL";
  url: string;
  width: number;
  height: number;
}

export interface faceReview_faceGroup_review_faces_imageFace_media {
  __typename: "Media";
  id: string;
  title: string;
  thumbnail: faceReview_faceGroup_review_faces_imageFace_media_thumbnail | null;
}

export interface faceReview_faceGroup_review_faces_imageFace {
  __typename: "ImageFace";
  id: string;
  rectangle: faceReview_faceGroup_review_faces_imageFace_rectangle;
  media: faceReview_faceGroup_review_faces_imageFace_media;
}

export interface faceReview_faceGroup_review_faces {
  __typename: "ReviewFace";
  imageFace: faceReview_faceGroup_review_faces_imageFace;
  doubt: number;
}

export interface faceReview_faceGroup_review {
  __typename: "FaceReview";
  faces: faceReview_faceGroup_review_faces[];
  confirmed: number;
  unconfirmed: number;
}

export interface faceReview_faceGroup_learnedModel {
  __typename: "LearnedModelInfo";
  /**
   * The person's faces users confirmed
   */
  positives: number;
  /**
   * Faces users said aren't the person, and confirmed faces of other persons
   */
  negatives: number;
  /**
   * When the model was learned
   */
  trainedAt: any;
}

export interface faceReview_faceGroup {
  __typename: "FaceGroup";
  id: string;
  label: string | null;
  /**
   * The learned model of the person, null while it has none
   */
  learnedModel: faceReview_faceGroup_learnedModel | null;
  review: faceReview_faceGroup_review;
}

export interface faceReview {
  faceGroup: faceReview_faceGroup;
}

export interface faceReviewVariables {
  id: string;
  limit?: number | null;
}
