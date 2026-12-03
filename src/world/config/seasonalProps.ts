import type { SeasonalEventId } from '../../kernel/types/activity';
import type { VoxelBaseModelId, VoxelModelPalette } from '../../kernel/types/voxel';

export interface SeasonalWorldPropPlacement {
  id: string;
  baseModel: VoxelBaseModelId;
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
  palette: VoxelModelPalette;
}

/**
 * Verified non-blocking 3D placements for seasonal props in open corners/margins
 * across A01, Central Spine, A04, and A06.
 */
export function getSeasonalWorldProps(eventId: SeasonalEventId): SeasonalWorldPropPlacement[] {
  if (eventId === 'normal') return [];

  if (eventId === 'tet') {
    return [
      {
        id: 'season-tet-tree-a01',
        baseModel: 'seasonal_tree',
        x: 9.75,
        y: 0,
        z: 10.85,
        rotY: 0.2,
        scale: 1.55,
        palette: { primary: '#facc15', secondary: '#dc2626', accent: '#fde047' },
      },
      {
        id: 'season-tet-lantern-1',
        baseModel: 'seasonal_lantern',
        x: 10.85,
        y: 2.2,
        z: 10.5,
        rotY: 0,
        scale: 1.15,
        palette: { primary: '#dc2626', secondary: '#facc15', accent: '#fef08a' },
      },
      {
        id: 'season-tet-lantern-2',
        baseModel: 'seasonal_lantern',
        x: 13.15,
        y: 2.2,
        z: 10.5,
        rotY: 0,
        scale: 1.15,
        palette: { primary: '#dc2626', secondary: '#facc15', accent: '#fef08a' },
      },
      {
        id: 'season-tet-banner-a06',
        baseModel: 'seasonal_banner',
        x: 1.0,
        y: 2.35,
        z: 11.4,
        rotY: 0,
        scale: 1.3,
        palette: { primary: '#dc2626', secondary: '#facc15', accent: '#ef4444' },
      },
      {
        id: 'season-tet-tree-a04',
        baseModel: 'seasonal_tree',
        x: -7.0,
        y: 0,
        z: -4.15,
        rotY: -0.4,
        scale: 1.35,
        palette: { primary: '#fb7185', secondary: '#b91c1c', accent: '#fde047' },
      },
      {
        id: 'season-tet-gift-a01',
        baseModel: 'gift_box',
        x: 10.35,
        y: 0,
        z: 10.85,
        rotY: 0.35,
        scale: 1.25,
        palette: { primary: '#dc2626', secondary: '#facc15', accent: '#fef08a' },
      },
    ];
  }

  if (eventId === 'christmas') {
    return [
      {
        id: 'season-xmas-tree-a01',
        baseModel: 'seasonal_tree',
        x: 9.75,
        y: 0,
        z: 10.85,
        rotY: 0,
        scale: 1.75,
        palette: { primary: '#15803d', secondary: '#dc2626', accent: '#facc15' },
      },
      {
        id: 'season-xmas-gift-1',
        baseModel: 'gift_box',
        x: 10.4,
        y: 0,
        z: 10.85,
        rotY: 0.25,
        scale: 1.2,
        palette: { primary: '#dc2626', secondary: '#f8fafc', accent: '#16a34a' },
      },
      {
        id: 'season-xmas-gift-2',
        baseModel: 'gift_box',
        x: 9.15,
        y: 0,
        z: 10.85,
        rotY: -0.3,
        scale: 1.05,
        palette: { primary: '#1d4ed8', secondary: '#facc15', accent: '#fef08a' },
      },
      {
        id: 'season-xmas-tree-a06',
        baseModel: 'seasonal_tree',
        x: 5.15,
        y: 0,
        z: 10.8,
        rotY: 0.4,
        scale: 1.5,
        palette: { primary: '#166534', secondary: '#ef4444', accent: '#fde047' },
      },
      {
        id: 'season-xmas-banner-spine',
        baseModel: 'seasonal_banner',
        x: -5.0,
        y: 2.35,
        z: 5.0,
        rotY: 0,
        scale: 1.3,
        palette: { primary: '#15803d', secondary: '#dc2626', accent: '#facc15' },
      },
    ];
  }

  // birthday
  return [
    {
      id: 'season-bday-banner-a01',
      baseModel: 'seasonal_banner',
      x: 12.0,
      y: 2.35,
      z: 10.9,
      rotY: 0,
      scale: 1.4,
      palette: { primary: '#ec4899', secondary: '#3b82f6', accent: '#facc15' },
    },
    {
      id: 'season-bday-banner-a06',
      baseModel: 'seasonal_banner',
      x: 1.0,
      y: 2.35,
      z: 11.4,
      rotY: 0,
      scale: 1.35,
      palette: { primary: '#8b5cf6', secondary: '#f59e0b', accent: '#10b981' },
    },
    {
      id: 'season-bday-gift-1',
      baseModel: 'gift_box',
      x: 9.75,
      y: 0,
      z: 10.85,
      rotY: 0.2,
      scale: 1.35,
      palette: { primary: '#8b5cf6', secondary: '#facc15', accent: '#ec4899' },
    },
    {
      id: 'season-bday-gift-2',
      baseModel: 'gift_box',
      x: 10.4,
      y: 0,
      z: 10.85,
      rotY: -0.35,
      scale: 1.15,
      palette: { primary: '#06b6d4', secondary: '#f43f5e', accent: '#fef08a' },
    },
    {
      id: 'season-bday-lantern-a04',
      baseModel: 'seasonal_lantern',
      x: -7.25,
      y: 2.2,
      z: -2.0,
      rotY: 0,
      scale: 1.1,
      palette: { primary: '#a855f7', secondary: '#facc15', accent: '#fde047' },
    },
  ];
}
