/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL query operation: personPublishPlan
// ====================================================

export interface personPublishPlan_personPublishPlan_media_thumbnail {
  __typename: "MediaURL";
  url: string;
  width: number;
  height: number;
}

export interface personPublishPlan_personPublishPlan_media {
  __typename: "Media";
  id: string;
  title: string;
  thumbnail: personPublishPlan_personPublishPlan_media_thumbnail | null;
}

export interface personPublishPlan_personPublishPlan {
  __typename: "PublishPlan";
  groupName: string;
  folder: string;
  media: personPublishPlan_personPublishPlan_media[];
}

export interface personPublishPlan_source {
  __typename: "FaceGroup";
  id: string;
  label: string | null;
}

export interface personPublishPlan_target {
  __typename: "FaceGroup";
  id: string;
  label: string | null;
  ownerGroupName: string | null;
}

export interface personPublishPlan {
  personPublishPlan: personPublishPlan_personPublishPlan;
  source: personPublishPlan_source;
  target: personPublishPlan_target;
}

export interface personPublishPlanVariables {
  person: string;
  target: string;
}
