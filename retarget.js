import * as THREE from 'three';

/**
 * HumanML3D 22-joint skeleton topology:
 *  0: pelvis      1: L_hip       2: R_hip       3: spine1
 *  4: L_knee      5: R_knee      6: spine2      7: L_ankle
 *  8: R_ankle     9: spine3     10: L_foot     11: R_foot
 * 12: neck       13: L_collar   14: R_collar   15: head
 * 16: L_shoulder 17: R_shoulder 18: L_elbow    19: R_elbow
 * 20: L_wrist    21: R_wrist
 */
export const HML_PARENTS = [
  -1, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 9, 9, 12, 13, 14, 16, 17, 18, 19
];

export const HML_CHAINS = [
  [0, 3, 6, 9, 12, 15],        // spine -> head
  [0, 1, 4, 7, 10],            // left leg
  [0, 2, 5, 8, 11],            // right leg
  [9, 13, 16, 18, 20],         // left arm
  [9, 14, 17, 19, 21],         // right arm
];

export const BONE_NAMES = {
  hips: 'DEF-hips',
  spine1: 'DEF-spine.001',
  spine2: 'DEF-spine.002',
  spine3: 'DEF-spine.003',
  neck: 'DEF-neck',
  head: 'DEF-head',
  shoulderL: 'DEF-shoulder.L',
  upperArmL: 'DEF-upper_arm.L',
  forearmL: 'DEF-forearm.L',
  handL: 'DEF-hand.L',
  shoulderR: 'DEF-shoulder.R',
  upperArmR: 'DEF-upper_arm.R',
  forearmR: 'DEF-forearm.R',
  handR: 'DEF-hand.R',
  thighL: 'DEF-thigh.L',
  shinL: 'DEF-shin.L',
  footL: 'DEF-foot.L',
  toeL: 'DEF-toe.L',
  thighR: 'DEF-thigh.R',
  shinR: 'DEF-shin.R',
  footR: 'DEF-foot.R',
  toeR: 'DEF-toe.R',
};

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _qSwing = new THREE.Quaternion();
const _qTmp = new THREE.Quaternion();

function makeBasisQuat(aimDir, hintZ, fallbackZ) {
  _y.copy(aimDir);
  if (_y.lengthSq() < 1e-8) _y.set(0, 1, 0);
  else _y.normalize();

  _z.copy(hintZ);
  _z.addScaledVector(_y, -_z.dot(_y));
  if (_z.lengthSq() < 1e-6) {
    _z.copy(fallbackZ || new THREE.Vector3(0, 0, 1));
    _z.addScaledVector(_y, -_z.dot(_y));
    if (_z.lengthSq() < 1e-6) {
      _z.set(1, 0, 0);
      _z.addScaledVector(_y, -_z.dot(_y));
    }
  }
  _z.normalize();
  _x.crossVectors(_y, _z).normalize();
  _z.crossVectors(_x, _y).normalize();

  _m.makeBasis(_x, _y, _z);
  return new THREE.Quaternion().setFromRotationMatrix(_m);
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Given 22 world-space 3D joint Vector3s, compute orthonormal world basis quaternions
 * for each retargeted mannequin bone.
 */
function computePoseBases(P) {
  const bases = {};

  // Hips: up = spine1 - pelvis, left = L_hip - R_hip, forward = left x up
  const hipsUp = _v1.subVectors(P[3], P[0]).clone().normalize();
  const hipsLeft = _v2.subVectors(P[1], P[2]).clone().normalize();
  const hipsFwd = new THREE.Vector3().crossVectors(hipsLeft, hipsUp).normalize();
  bases.hips = makeBasisQuat(hipsUp, hipsFwd, new THREE.Vector3(0, 0, 1));

  // Shoulders forward
  const shLeft = new THREE.Vector3().subVectors(P[16], P[17]).normalize();
  const torsoUp = new THREE.Vector3().subVectors(P[12], P[6]).normalize();
  const shFwd = new THREE.Vector3().crossVectors(shLeft, torsoUp).normalize();
  const midFwd = hipsFwd.clone().lerp(shFwd, 0.5).normalize();

  // Spine chain & neck
  bases.spine1 = makeBasisQuat(new THREE.Vector3().subVectors(P[6], P[3]), midFwd, hipsFwd);
  bases.spine2 = makeBasisQuat(new THREE.Vector3().subVectors(P[9], P[6]), shFwd, hipsFwd);
  bases.spine3 = makeBasisQuat(new THREE.Vector3().subVectors(P[12], P[9]), shFwd, hipsFwd);
  bases.neck = makeBasisQuat(new THREE.Vector3().subVectors(P[15], P[12]), shFwd, hipsFwd);

  // Clavicles / shoulders
  bases.shoulderL = makeBasisQuat(new THREE.Vector3().subVectors(P[16], P[13]), shFwd, torsoUp);
  bases.shoulderR = makeBasisQuat(new THREE.Vector3().subVectors(P[17], P[14]), shFwd, torsoUp);

  // Left arm (upper arm with elbow-bend pole + 1-DOF hinge forearm)
  const uArmL = new THREE.Vector3().subVectors(P[18], P[16]).normalize();
  const fArmL = new THREE.Vector3().subVectors(P[20], P[18]).normalize();
  const bendL = fArmL.clone().addScaledVector(uArmL, -fArmL.dot(uArmL));
  const bendMagL = bendL.length();
  const wBendL = smoothstep(0.08, 0.35, bendMagL);
  const armHintL = shFwd.clone().normalize();
  if (bendMagL > 1e-4) {
    bendL.divideScalar(bendMagL);
    armHintL.lerp(bendL, wBendL).normalize();
  }
  bases.upperArmL = makeBasisQuat(uArmL, armHintL, shFwd);
  _qSwing.setFromUnitVectors(uArmL, fArmL);
  bases.forearmL = _qSwing.clone().multiply(bases.upperArmL);

  // Right arm
  const uArmR = new THREE.Vector3().subVectors(P[19], P[17]).normalize();
  const fArmR = new THREE.Vector3().subVectors(P[21], P[19]).normalize();
  const bendR = fArmR.clone().addScaledVector(uArmR, -fArmR.dot(uArmR));
  const bendMagR = bendR.length();
  const wBendR = smoothstep(0.08, 0.35, bendMagR);
  const armHintR = shFwd.clone().normalize();
  if (bendMagR > 1e-4) {
    bendR.divideScalar(bendMagR);
    armHintR.lerp(bendR, wBendR).normalize();
  }
  bases.upperArmR = makeBasisQuat(uArmR, armHintR, shFwd);
  _qSwing.setFromUnitVectors(uArmR, fArmR);
  bases.forearmR = _qSwing.clone().multiply(bases.upperArmR);

  // Left leg (thigh with knee-forward pole + 1-DOF hinge shin)
  const thighL = new THREE.Vector3().subVectors(P[4], P[1]).normalize();
  const shinL = new THREE.Vector3().subVectors(P[7], P[4]).normalize();
  // Shin bends backward relative to thigh, so negative perpendicular points forward (kneecap)
  const kneePoleL = shinL.clone().addScaledVector(thighL, -shinL.dot(thighL)).negate();
  const kneeMagL = kneePoleL.length();
  const wKneeL = smoothstep(0.08, 0.35, kneeMagL);
  const legHintL = hipsFwd.clone().normalize();
  if (kneeMagL > 1e-4) {
    kneePoleL.divideScalar(kneeMagL);
    legHintL.lerp(kneePoleL, wKneeL).normalize();
  }
  bases.thighL = makeBasisQuat(thighL, legHintL, hipsFwd);
  _qSwing.setFromUnitVectors(thighL, shinL);
  bases.shinL = _qSwing.clone().multiply(bases.thighL);
  const footDirL = new THREE.Vector3().subVectors(P[10], P[7]).normalize();
  bases.footL = makeBasisQuat(footDirL, shinL.clone().negate(), hipsFwd);

  // Right leg
  const thighR = new THREE.Vector3().subVectors(P[5], P[2]).normalize();
  const shinR = new THREE.Vector3().subVectors(P[8], P[5]).normalize();
  const kneePoleR = shinR.clone().addScaledVector(thighR, -shinR.dot(thighR)).negate();
  const kneeMagR = kneePoleR.length();
  const wKneeR = smoothstep(0.08, 0.35, kneeMagR);
  const legHintR = hipsFwd.clone().normalize();
  if (kneeMagR > 1e-4) {
    kneePoleR.divideScalar(kneeMagR);
    legHintR.lerp(kneePoleR, wKneeR).normalize();
  }
  bases.thighR = makeBasisQuat(thighR, legHintR, hipsFwd);
  _qSwing.setFromUnitVectors(thighR, shinR);
  bases.shinR = _qSwing.clone().multiply(bases.thighR);
  const footDirR = new THREE.Vector3().subVectors(P[11], P[8]).normalize();
  bases.footR = makeBasisQuat(footDirR, shinR.clone().negate(), hipsFwd);

  return bases;
}

const ORDERED_KEYS = [
  'hips',
  'spine1', 'spine2', 'spine3', 'neck',
  'shoulderL', 'upperArmL', 'forearmL',
  'shoulderR', 'upperArmR', 'forearmR',
  'thighL', 'shinL', 'footL',
  'thighR', 'shinR', 'footR',
];

const KEY_TO_HML_IDX = {
  hips: 0, thighL: 1, thighR: 2, spine1: 3, shinL: 4, shinR: 5,
  spine2: 6, footL: 7, footR: 8, spine3: 9, toeL: 10, toeR: 11,
  neck: 12, shoulderL: 13, shoulderR: 14, head: 15,
  upperArmL: 16, upperArmR: 17, forearmL: 18, forearmR: 19,
  handL: 20, handR: 21,
};

/**
 * Retargets either HumanML3D (T, 22, 3) joint trajectories OR native bone-quaternion clips
 * onto a cloned Quaternius CC0 Mannequin scene root.
 */
export class MannequinRetargeter {
  constructor(modelRoot) {
    this.root = modelRoot;
    this.bones = {};
    this.allBonesByName = {};
    this.restLocalQuat = {};
    this.restLocalPos = {};
    this.bindWorldQuat = {};
    this.bindBasisInv = {};
    this.rootWorldQuat = new THREE.Quaternion();
    this.rootWorldQuatInv = new THREE.Quaternion();

    modelRoot.updateMatrixWorld(true);
    this.bonesByNorm = {};
    this.allBindWorldQuat = {};
    this.orderedAllBones = [];
    const normName = (s) => s.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase();
    modelRoot.traverse((obj) => {
      if (obj.isBone) {
        this.allBonesByName[obj.name] = obj;
        this.bonesByNorm[normName(obj.name)] = obj;
        this.restLocalQuat[obj.name] = obj.quaternion.clone();
        this.restLocalPos[obj.name] = obj.position.clone();
        const wq = new THREE.Quaternion();
        obj.getWorldQuaternion(wq);
        this.allBindWorldQuat[obj.name] = wq;
        this.orderedAllBones.push(obj);
      }
    });

    for (const [k, name] of Object.entries(BONE_NAMES)) {
      const found = this.allBonesByName[name] || this.bonesByNorm[normName(name)];
      if (found) {
        this.bones[k] = found;
      } else {
        console.warn(`MannequinRetargeter: missing bone ${k} (${name})`);
      }
    }

    // Root parent of DEF-hips (usually 'root')
    const hipsParent = this.bones.hips.parent;
    hipsParent.getWorldQuaternion(this.rootWorldQuat);
    this.rootWorldQuatInv.copy(this.rootWorldQuat).invert();

    // Extract mannequin's exact bind-pose 22 joint world positions
    const bindP = new Array(22);
    for (const [k, idx] of Object.entries(KEY_TO_HML_IDX)) {
      const b = this.bones[k];
      bindP[idx] = new THREE.Vector3();
      b.getWorldPosition(bindP[idx]);
    }
    this.bindHipsPos = bindP[0].clone();
    this.bindLegLength =
      bindP[1].distanceTo(bindP[4]) + bindP[4].distanceTo(bindP[7]) + 0.104;

    // Precompute bind world quaternions & inverse bind bases
    const bindBases = computePoseBases(bindP);
    for (const k of ORDERED_KEYS) {
      const b = this.bones[k];
      const wq = new THREE.Quaternion();
      b.getWorldQuaternion(wq);
      this.bindWorldQuat[k] = wq;
      this.bindBasisInv[k] = bindBases[k].clone().invert();
    }

    // Gentle relaxed finger curl so HumanML3D hands look natural
    this.fingerBones = [];
    for (const [name, bone] of Object.entries(this.allBonesByName)) {
      if (name.startsWith('DEF-f_') || name.startsWith('DEF-thumb')) {
        this.fingerBones.push({ name, bone, rest: bone.quaternion.clone() });
      }
    }
  }

  resetToBindPose() {
    for (const [name, bone] of Object.entries(this.allBonesByName)) {
      bone.quaternion.copy(this.restLocalQuat[name]);
      bone.position.copy(this.restLocalPos[name]);
    }
    this.root.updateMatrixWorld(true);
  }

  applyRelaxedFingers(amount = 0.25) {
    const qCurl = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), amount);
    for (const fb of this.fingerBones) {
      if (fb.name.startsWith('DEF-thumb')) {
        fb.bone.quaternion.copy(fb.rest);
      } else {
        fb.bone.quaternion.copy(fb.rest).multiply(qCurl);
      }
    }
  }

  /**
   * Apply a HumanML3D frame (22 x 3 array) with linear interpolation between frames.
   */
  applyHumanML3DFrame(clip, frameFloat, { inPlace = false } = {}) {
    const joints = clip.joints;
    const T = joints.length;
    if (T === 0) return;

    const f0 = Math.max(0, Math.min(T - 1, Math.floor(frameFloat)));
    const f1 = Math.min(T - 1, f0 + 1);
    const alpha = frameFloat - f0;

    // Interpolate 22 joint positions
    const P = new Array(22);
    for (let j = 0; j < 22; j++) {
      const a = joints[f0][j];
      const b = joints[f1][j];
      P[j] = new THREE.Vector3(
        a[0] + (b[0] - a[0]) * alpha,
        a[1] + (b[1] - a[1]) * alpha,
        a[2] + (b[2] - a[2]) * alpha
      );
    }

    // Scale factor from clip skeleton leg length to mannequin leg length
    if (clip._scale === undefined) {
      const p0 = joints[0];
      const v = (i) => new THREE.Vector3(p0[i][0], p0[i][1], p0[i][2]);
      const srcLeg = v(1).distanceTo(v(4)) + v(4).distanceTo(v(7)) + 0.08;
      clip._scale = srcLeg > 0.2 ? this.bindLegLength / srcLeg : 1.0;

      // Ground offset (min foot Y across clip)
      let minY = Infinity;
      for (let t = 0; t < T; t++) {
        for (const fi of [7, 8, 10, 11]) {
          if (joints[t][fi][1] < minY) minY = joints[t][fi][1];
        }
      }
      clip._minY = isFinite(minY) ? minY : 0;
      clip._startX = joints[0][0][0];
      clip._startZ = joints[0][0][2];
    }

    const scale = clip._scale;
    const bases = computePoseBases(P);

    // Reset unmapped bones (head, hands, toes) to rest
    for (const k of ['head', 'handL', 'handR', 'toeL', 'toeR']) {
      if (this.bones[k]) {
        this.bones[k].quaternion.copy(this.restLocalQuat[this.bones[k].name]);
      }
    }
    this.applyRelaxedFingers(0.28);

    // Compute world rotation of each mapped bone and convert to local quaternion
    const solvedWorld = {};
    for (const k of ORDERED_KEYS) {
      const bone = this.bones[k];
      // q_delta = targetBasis * inv(bindBasis)
      const qDelta = bases[k].clone().multiply(this.bindBasisInv[k]);
      const qWorld = qDelta.multiply(this.bindWorldQuat[k]);
      solvedWorld[bone.name] = qWorld;

      const parentName = bone.parent ? bone.parent.name : null;
      const parentWorld =
        parentName && solvedWorld[parentName]
          ? solvedWorld[parentName]
          : this.rootWorldQuat;

      _qTmp.copy(parentWorld).invert().multiply(qWorld);
      // Slight damping on clavicles to avoid over-shrugging noisy mocap shoulders
      if (k === 'shoulderL' || k === 'shoulderR') {
        const rest = this.restLocalQuat[bone.name];
        _qTmp.copy(rest).slerp(_qTmp, 0.55);
        solvedWorld[bone.name] = parentWorld.clone().multiply(_qTmp);
      }
      bone.quaternion.copy(_qTmp);
    }

    // Root translation on DEF-hips in its parent ('root') local space
    const rx = inPlace ? 0 : (P[0].x - clip._startX) * scale;
    const rz = inPlace ? 0 : (P[0].z - clip._startZ) * scale;
    const ry = (P[0].y - clip._minY) * scale;

    // World target for DEF-hips (keeping bind Z-offset subtle)
    const worldHips = new THREE.Vector3(rx, Math.max(0.05, ry), rz);
    const localHips = worldHips.applyQuaternion(this.rootWorldQuatInv);
    this.bones.hips.position.copy(localHips);
    this.root.updateMatrixWorld(true);
  }

  /**
   * Apply a native bone-quaternion clip (used by UniMate when animating this exact rig directly!)
   */
  applyNativeBoneFrame(clip, frameFloat, { inPlace = false } = {}) {
    const T = clip.num_frames;
    if (T === 0) return;

    const f0 = Math.max(0, Math.min(T - 1, Math.floor(frameFloat)));
    const f1 = Math.min(T - 1, f0 + 1);
    const alpha = frameFloat - f0;

    this.resetToBindPose();

    const qa = new THREE.Quaternion();
    const qb = new THREE.Quaternion();

    for (const [boneName, frames] of Object.entries(clip.bone_quats || {})) {
      const bone = this.allBonesByName[boneName] || this.bonesByNorm[boneName.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase()];
      if (!bone) continue;
      const a = frames[f0];
      const b = frames[f1];
      qa.set(a[0], a[1], a[2], a[3]);
      qb.set(b[0], b[1], b[2], b[3]);
      bone.quaternion.copy(qa).slerp(qb, alpha);
    }

    if (clip.root_pos && clip.root_pos.length > 0) {
      const p0 = clip.root_pos[f0];
      const p1 = clip.root_pos[f1];
      const s0 = clip.root_pos[0];
      const px = p0[0] + (p1[0] - p0[0]) * alpha;
      const py = p0[1] + (p1[1] - p0[1]) * alpha;
      const pz = p0[2] + (p1[2] - p0[2]) * alpha;
      const worldPos = new THREE.Vector3(
        inPlace ? 0 : px - s0[0],
        py,
        inPlace ? 0 : pz - s0[2]
      );
      if (clip.root_space === 'local') {
        const restPos = this.restLocalPos[this.bones.hips.name];
        this.bones.hips.position.set(
          inPlace ? restPos.x : px,
          py,
          inPlace ? restPos.z : pz
        );
      } else {
        this.bones.hips.position.copy(worldPos.applyQuaternion(this.rootWorldQuatInv));
      }
    }

    this.root.updateMatrixWorld(true);
  }

  /**
   * Apply native 52-bone world T-pose-relative delta quaternions (used by Tuned UniMate!).
   * Drives every bone in the rig directly including all fingers, wrists, head, spine, and limbs.
   */
  applyNativeWorldDeltasFrame(clip, frameFloat, { inPlace = false } = {}) {
    const T = clip.num_frames;
    if (T === 0) return;

    const f0 = Math.max(0, Math.min(T - 1, Math.floor(frameFloat)));
    const f1 = Math.min(T - 1, f0 + 1);
    const alpha = frameFloat - f0;

    // Cache normalized lookup map from clip's bone names -> Three.js sanitized bone names
    if (!clip._deltaMap) {
      const normName = (s) => s.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase();
      clip._deltaMap = {};
      for (const [rawName, frames] of Object.entries(clip.world_delta_quats || {})) {
        const bone = this.allBonesByName[rawName] || this.bonesByNorm[normName(rawName)];
        if (bone) clip._deltaMap[bone.name] = frames;
      }
    }

    const qa = new THREE.Quaternion();
    const qb = new THREE.Quaternion();
    const qDelta = new THREE.Quaternion();
    const solvedWorld = {};

    // Traverse all bones in parent-before-child order (pre-order from traverse)
    for (const bone of this.orderedAllBones) {
      if (bone.name === 'root') {
        solvedWorld[bone.name] = this.rootWorldQuat.clone();
        continue;
      }
      const frames = clip._deltaMap[bone.name];
      const parentName = bone.parent ? bone.parent.name : null;
      const parentWorld =
        parentName && solvedWorld[parentName]
          ? solvedWorld[parentName]
          : this.rootWorldQuat;

      if (frames) {
        const a = frames[f0];
        const b = frames[f1];
        qa.set(a[0], a[1], a[2], a[3]);
        qb.set(b[0], b[1], b[2], b[3]);
        qDelta.copy(qa).slerp(qb, alpha).normalize();
        const qWorld = qDelta.clone().multiply(this.allBindWorldQuat[bone.name]);
        solvedWorld[bone.name] = qWorld;
        _qTmp.copy(parentWorld).invert().multiply(qWorld);
        bone.quaternion.copy(_qTmp);
      } else {
        bone.quaternion.copy(this.restLocalQuat[bone.name]);
        solvedWorld[bone.name] = parentWorld.clone().multiply(bone.quaternion);
      }
    }

    if (clip.root_pos && clip.root_pos.length > 0) {
      const p0 = clip.root_pos[f0];
      const p1 = clip.root_pos[f1];
      const s0 = clip.root_pos[0];
      const px = p0[0] + (p1[0] - p0[0]) * alpha;
      const py = p0[1] + (p1[1] - p0[1]) * alpha;
      const pz = p0[2] + (p1[2] - p0[2]) * alpha;
      const worldHips = new THREE.Vector3(
        inPlace ? 0 : px - s0[0],
        Math.max(0.05, py),
        inPlace ? 0 : pz - s0[2]
      );
      this.bones.hips.position.copy(worldHips.applyQuaternion(this.rootWorldQuatInv));
    }

    this.root.updateMatrixWorld(true);
  }
}
