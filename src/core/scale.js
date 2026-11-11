// The one place where plan units (feet) and cabinet units (inches) are converted.
// Plan data (walls, openings, room polygons, run link origins) is in feet. Cabinet and run data (u, width, depth, lengthIn) is in inches.
export const INCHES_PER_FOOT = 12;
export const feetToInches = (feet) => feet * INCHES_PER_FOOT;
export const inchesToFeet = (inches) => inches / INCHES_PER_FOOT;
export const pointFeetToInches = (p) => ({ x: feetToInches(p.x), y: feetToInches(p.y) });
export const pointInchesToFeet = (p) => ({ x: inchesToFeet(p.x), y: inchesToFeet(p.y) });
