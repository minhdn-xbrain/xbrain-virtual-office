import * as THREE from 'three';
import { OFFICE_MAP_DATA } from '../map/officeMapData';

/**
 * Builds the map-defined office footprint, including its curved NW corner when configured.
 * In 2D shape space (u, v), rotating the mesh by [-Math.PI/2, 0, 0] maps (u, v) -> world (X = u, Z = -v).
 */
export function createOfficeFootprintShape(inset = 0): THREE.Shape {
  const hw = OFFICE_MAP_DATA.halfWidth - inset;
  const hd = OFFICE_MAP_DATA.halfDepth - inset;
  const cc = OFFICE_MAP_DATA.curvedCorner;
  const shape = new THREE.Shape();

  if (cc && cc.quadrant === 'NW') {
    const r = Math.max(0.5, cc.radius - inset);
    const cu = cc.centerX;
    const cv = -cc.centerZ; // v = -Z
    shape.moveTo(-hw, -hd); // Southwest corner
    shape.lineTo(hw, -hd); // Southeast corner
    shape.lineTo(hw, hd); // Northeast corner
    shape.lineTo(cu, cv + r); // North curve endpoint
    shape.absarc(cu, cv, r, Math.PI / 2, Math.PI, false); // Northwest quarter-circle arc
    shape.lineTo(-hw, -hd);
    shape.closePath();
  } else {
    shape.moveTo(-hw, -hd);
    shape.lineTo(hw, -hd);
    shape.lineTo(hw, hd);
    shape.lineTo(-hw, hd);
    shape.closePath();
  }

  return shape;
}
