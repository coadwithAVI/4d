/**
 * math4d.js — rotations in four dimensions, and the projection that lets you
 * look at the result with three-dimensional eyes.
 *
 * A rotation in 4D happens *in a plane*, not around an axis. There are six of
 * them: xy, xz, yz (the ordinary 3D rotations), plus xw, yw, zw — the three
 * that no rigid 3D object can perform. Those last three are the reason a
 * hyper-object seems to turn inside-out while you watch it.
 */

export const DEG = Math.PI / 180;

/**
 * Build a rotator. `angles` are radians per plane; every plane is applied in a
 * fixed order. The function writes the rotated point into `out`.
 *
 * @param {{xy?:number,xz?:number,yz?:number,xw?:number,yw?:number,zw?:number}} angles
 * @returns {(x:number,y:number,z:number,w:number,out:number[]|Float32Array) => number[]|Float32Array}
 */
export function makeRotator(angles = {}) {
  const xy = angles.xy || 0;
  const xz = angles.xz || 0;
  const yz = angles.yz || 0;
  const xw = angles.xw || 0;
  const yw = angles.yw || 0;
  const zw = angles.zw || 0;

  const cxy = Math.cos(xy), sxy = Math.sin(xy);
  const cxz = Math.cos(xz), sxz = Math.sin(xz);
  const cyz = Math.cos(yz), syz = Math.sin(yz);
  const cxw = Math.cos(xw), sxw = Math.sin(xw);
  const cyw = Math.cos(yw), syw = Math.sin(yw);
  const czw = Math.cos(zw), szw = Math.sin(zw);

  return function rotate(x, y, z, w, out) {
    let t;

    t = x * cxy - y * sxy; y = x * sxy + y * cxy; x = t;
    t = x * cxz - z * sxz; z = x * sxz + z * cxz; x = t;
    t = y * cyz - z * syz; z = y * syz + z * cyz; y = t;
    t = x * cxw - w * sxw; w = x * sxw + w * cxw; x = t;
    t = y * cyw - w * syw; w = y * syw + w * cyw; y = t;
    t = z * czw - w * szw; w = z * szw + w * czw; z = t;

    out[0] = x;
    out[1] = y;
    out[2] = z;
    out[3] = w;
    return out;
  };
}

/**
 * Build a projector from 4D to 3D.
 *
 * The fourth axis is turned into perspective, exactly the way a 3D object
 * becomes a 2D shadow:
 *
 *     scale = D / (D - w)        (D = how far the 4D eye is away)
 *
 * Slices with large w look bigger (nearer the eye), slices with small w look
 * smaller. Clamping keeps a point that would land behind the eye from
 * exploding across the screen.
 *
 * @param {object} angles radians, as accepted by {@link makeRotator}
 * @param {number} distance distance from the eye to the origin of the w axis
 * @returns {(src: Float32Array, dst: Float32Array) => void}
 */
export function makeProjector(angles = {}, distance = 6) {
  const rotate = makeRotator(angles);
  const scratch = new Float32Array(4);

  const D = Math.max(0.05, distance);
  const NEAR = Math.min(0.4, D * 0.25);
  const MAX_SCALE = 9;

  return function project(src, dst) {
    for (let i = 0, j = 0; i < src.length; i += 4, j += 3) {
      rotate(src[i], src[i + 1], src[i + 2], src[i + 3], scratch);

      let den = D - scratch[3];
      if (den < NEAR) den = NEAR;
      let k = D / den;
      if (k > MAX_SCALE) k = MAX_SCALE;

      dst[j] = scratch[0] * k;
      dst[j + 1] = scratch[1] * k;
      dst[j + 2] = scratch[2] * k;
    }
  };
}

/** Rotate and project a single point — handy for axes and small checks. */
export function projectPoint(x, y, z, w, angles, distance) {
  const src = new Float32Array([x, y, z, w]);
  const dst = new Float32Array(3);
  makeProjector(angles, distance)(src, dst);
  return [dst[0], dst[1], dst[2]];
}
