import {ImageHighlightMark} from '../store/contentStore';

export interface HighlightArrowGeometry {
  idx: number;
  cx: number;
  cy: number;
  ux: number;
  uy: number;
  tipX: number;
  tipY: number;
  tailX: number;
  tailY: number;
  p1x: number;
  p1y: number;
  p2x: number;
  p2y: number;
  badgeText: string;
  badgeLeft: number;
  badgeTop: number;
}

/**
 * Computes SVG arrow endpoints, arrowhead polygon coordinates, and badge position
 * for a highlighted region. When `mark.arrowAngle` is set (`0`..`359` degrees,
 * where `0` points up, `90` points right, `180` points down, `270` points left),
 * the arrow approaches along that exact rotated compass direction.
 */
export function computeHighlightArrowGeometry(
  mark: ImageHighlightMark,
  idx: number,
  totalMarks: number,
  rw: number,
  rh: number,
  options?: {headLen?: number; arrowLength?: number},
): HighlightArrowGeometry {
  const headLen = options?.headLen ?? 15;
  const customArrowLen =
    options?.arrowLength ??
    Math.min(54, Math.max(30, Math.round(Math.min(rw, rh) * 0.14)));

  const boxLeft = mark.x * rw;
  const boxRight = (mark.x + mark.w) * rw;
  const boxTop = mark.y * rh;
  const boxBottom = (mark.y + mark.h) * rh;
  const cx = (mark.x + mark.w / 2) * rw;
  const cy = (mark.y + mark.h / 2) * rh;

  let tipX = cx;
  let tipY = cy;
  let tailX = cx;
  let tailY = cy;
  let fromBelow = false;
  let horizontalMode = false;

  if (typeof mark.arrowAngle === 'number' && Number.isFinite(mark.arrowAngle)) {
    const deg = ((mark.arrowAngle % 360) + 360) % 360;
    const rad = (deg * Math.PI) / 180;
    const dirX = Math.sin(rad);
    const dirY = -Math.cos(rad);
    const halfW = (mark.w * rw) / 2;
    const halfH = (mark.h * rh) / 2;
    const tx = Math.abs(dirX) > 1e-4 ? halfW / Math.abs(dirX) : Number.POSITIVE_INFINITY;
    const ty = Math.abs(dirY) > 1e-4 ? halfH / Math.abs(dirY) : Number.POSITIVE_INFINITY;
    const edgeDist = Math.min(tx, ty) + 3;

    tipX = Math.max(8, Math.min(rw - 8, cx - dirX * edgeDist));
    tipY = Math.max(8, Math.min(rh - 8, cy - dirY * edgeDist));
    tailX = Math.max(8, Math.min(rw - 8, tipX - dirX * customArrowLen));
    tailY = Math.max(8, Math.min(rh - 8, tipY - dirY * customArrowLen));
    fromBelow = dirY < -0.15;
    horizontalMode = Math.abs(dirX) > Math.abs(dirY);
  } else {
    const spaceAbove = boxTop;
    const spaceBelow = rh - boxBottom;
    const spaceLeft = boxLeft;
    const spaceRight = rw - boxRight;

    if (spaceAbove >= 42 || spaceBelow >= 42) {
      fromBelow = spaceAbove < 52 && spaceBelow >= spaceAbove;
      tipX = cx;
      tipY = fromBelow
        ? Math.min(rh - 8, boxBottom + 3)
        : Math.max(8, boxTop - 3);
      tailY = fromBelow
        ? Math.min(rh - 12, tipY + Math.min(50, Math.max(26, spaceBelow - 10)))
        : Math.max(12, tipY - Math.min(50, Math.max(26, spaceAbove - 10)));
      tailX =
        cx < rw / 2
          ? Math.min(rw - 18, cx + 22)
          : Math.max(18, cx - 22);
    } else {
      horizontalMode = true;
      const fromLeft = spaceLeft >= spaceRight;
      tipY = cy;
      tipX = fromLeft
        ? Math.max(8, boxLeft - 2)
        : Math.min(rw - 8, boxRight + 2);
      tailX = fromLeft
        ? Math.max(12, tipX - 38)
        : Math.min(rw - 12, tipX + 38);
      tailY = cy < rh / 2 ? Math.min(rh - 18, cy + 16) : Math.max(18, cy - 16);
    }
  }

  const dx = tipX - tailX;
  const dy = tipY - tailY;
  const vecLen = Math.max(1, Math.hypot(dx, dy));
  const ux = dx / vecLen;
  const uy = dy / vecLen;

  const angle = Math.atan2(dy, dx);
  const p1x = tipX - headLen * Math.cos(angle - Math.PI / 6);
  const p1y = tipY - headLen * Math.sin(angle - Math.PI / 6);
  const p2x = tipX - headLen * Math.cos(angle + Math.PI / 6);
  const p2y = tipY - headLen * Math.sin(angle + Math.PI / 6);

  const badgeText = mark.label
    ? totalMarks > 1
      ? `${idx + 1}. ${mark.label}`
      : mark.label
    : totalMarks > 1
      ? `#${idx + 1}`
      : '';

  const badgeWidthEst = Math.min(180, Math.max(84, badgeText.length * 7.2 + 20));
  const badgeLeft = horizontalMode
    ? Math.max(
        6,
        Math.min(
          Math.max(6, rw - badgeWidthEst - 6),
          Math.min(tailX, rw - badgeWidthEst) - 10,
        ),
      )
    : Math.max(
        6,
        Math.min(Math.max(6, rw - badgeWidthEst - 6), tailX - badgeWidthEst / 2),
      );
  const badgeTop = fromBelow
    ? Math.min(Math.max(6, rh - 26), tailY + 4)
    : Math.max(4, Math.min(Math.max(4, rh - 26), tailY - 26));

  return {
    idx,
    cx,
    cy,
    ux,
    uy,
    tipX,
    tipY,
    tailX,
    tailY,
    p1x,
    p1y,
    p2x,
    p2y,
    badgeText,
    badgeLeft,
    badgeTop,
  };
}
