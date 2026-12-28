/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

//==============================================================
// START Enums and Input Objects
//==============================================================

/**
 * Supported language translations of the user interface
 */
/**
 * What Photoview does with a folder and, unless set otherwise, its subfolders
 */
export enum FaceAnalysisState {
  BUILT_IN = 'BUILT_IN',
  DONE = 'DONE',
  FAILED = 'FAILED',
  PENDING = 'PENDING',
}

export enum FolderMode {
  EXCLUDE = 'EXCLUDE',
  NORMAL = 'NORMAL',
  NO_FACES = 'NO_FACES',
}

export enum LanguageTranslation {
  Basque = 'Basque',
  Danish = 'Danish',
  Dutch = 'Dutch',
  English = 'English',
  French = 'French',
  German = 'German',
  Italian = 'Italian',
  Japanese = 'Japanese',
  Polish = 'Polish',
  Portuguese = 'Portuguese',
  Russian = 'Russian',
  SimplifiedChinese = 'SimplifiedChinese',
  Spanish = 'Spanish',
  Swedish = 'Swedish',
  TraditionalChineseHK = 'TraditionalChineseHK',
  TraditionalChineseTW = 'TraditionalChineseTW',
  Turkish = 'Turkish',
  Ukrainian = 'Ukrainian',
}

export enum MediaType {
  Photo = 'Photo',
  Video = 'Video',
}

/**
 * Specified the type a particular notification is of
 */
export enum NotificationType {
  Close = 'Close',
  Message = 'Message',
  Progress = 'Progress',
}

/**
 * How duplicates are found
 */
export enum DuplicateMatch {
  CONTENT = 'CONTENT',
  FILE_NAME = 'FILE_NAME',
}

/**
 * Used to specify which order to sort items in
 */
export enum OrderDirection {
  ASC = 'ASC',
  DESC = 'DESC',
}

/**
 * How to order photos
 */
export enum PhotoOrder {
  NEWEST_FIRST = 'NEWEST_FIRST',
  OLDEST_FIRST = 'OLDEST_FIRST',
  RANDOM = 'RANDOM',
}

/**
 * How to sort shared media
 */
export enum SharedMediaOrder {
  DATE_SHARED = 'DATE_SHARED',
  DATE_SHOT = 'DATE_SHOT',
}

/**
 * How the people page orders persons
 */
export enum FaceGroupOrder {
  COUNT = 'COUNT',
  NAME = 'NAME',
}

/**
 * Which persons the people page shows; a field left out keeps all
 */
export interface FaceGroupFilter {
  named?: boolean | null
  own?: boolean | null
  userGroupId?: string | null
  hidden?: boolean | null
}

export interface FaceServiceSettingsInput {
  model?: string | null
  detThreshold?: number | null
  minFace?: number | null
  namedSimilarity?: number | null
  unnamedSimilarity?: number | null
  paused?: boolean | null
}

//==============================================================
// END Enums and Input Objects
//==============================================================
