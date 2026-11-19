// @ts-check
export function buildFloor(room, { thickness = 0.5, elevation = 0 } = {}) {
  if (!(thickness > 0)) throw new Error('Thickness must be positive');
  return {
    kind: 'floor',
    outline: room.interior,
    holes: room.holes,
    thickness,
    topElevation: elevation,
    bottomElevation: elevation - thickness,
    area: room.area,
    volume: room.area * thickness,
  };
}
export function buildCeiling(room, { height = 8, thickness = 0.1 } = {}) {
  if (!(height > 0) || !(thickness > 0)) throw new Error('Invalid ceiling dimensions');
  return { kind: 'ceiling', outline: room.interior, holes: room.holes, thickness, bottomElevation: height, topElevation: height + thickness, area: room.area };
}
export const roomVolume = (room, height) => room.area * height;
