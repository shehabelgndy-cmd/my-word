export type MediaType = 'image' | 'video';
export type AspectRatioType = 'portrait' | 'landscape' | 'square';

export interface MomentItem {
  id: string;
  mediaUrl: string;
  mediaType: MediaType;
  caption: string;
  hint?: string;
  aspectRatio: AspectRatioType;
  orderIndex: number;
  isPublic: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface SongItem {
  id: string;
  title: string;
  artist?: string;
  audioUrl: string;
  isActive: boolean;
  isPublic: boolean;
  orderIndex: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface SiteSettings {
  heroTitle: string;
  heroSubtitle: string;
  fianceeName: string;
  signature: string;
  updatedAt?: string;
}

export interface CloudinaryConfig {
  cloudName: string;
  uploadPreset: string;
  folder: string;
  updatedAt?: string;
}
