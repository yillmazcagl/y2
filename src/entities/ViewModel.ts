import * as THREE from 'three';
import { CHARACTERS, CharacterId } from '../config/constants';
import { buildOglusModel } from '../world/LevelGenerator';

/**
 * Dual-pass viewmodel scene rendered after renderer.clearDepth() so the flashlight,
 * Stun Gun, and cradled Oğluş NEVER clip into walls or pillars (PDF Mechanism #7).
 */
export class ViewModel {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.05, 10);

  private readonly flashlightGroup = new THREE.Group();
  private readonly stunGunGroup = new THREE.Group();
  private readonly oglusGroup: THREE.Group;
  private readonly coilMat: THREE.MeshStandardMaterial;
  private readonly muzzleFlashLight: THREE.PointLight;
  private readonly sleeveMat: THREE.MeshStandardMaterial;

  private bobPhase = 0;
  private recoil = 0;
  private flashTimer = 0;

  constructor() {
    this.camera.position.set(0, 0, 0);

    // Subtle viewmodel key + cool fill lighting
    const hemi = new THREE.HemisphereLight(0xd8f5ee, 0x223836, 1.35);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight(0xfff6e5, 1.2);
    key.position.set(1.5, 2.2, 2.0);
    this.scene.add(key);

    this.sleeveMat = new THREE.MeshStandardMaterial({ color: 0x314e6b, roughness: 0.68 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c7a5, roughness: 0.6 });
    const gunBodyMat = new THREE.MeshStandardMaterial({ color: 0x4b5c6b, roughness: 0.32, metalness: 0.72 });
    const gripMat = new THREE.MeshStandardMaterial({ color: 0x243038, roughness: 0.72, metalness: 0.15 });
    const rim = new THREE.DirectionalLight(0x88f2e0, 0.9);
    rim.position.set(-1.5, 1.0, -1.8);
    this.scene.add(rim);
    this.coilMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x00e5ff,
      emissiveIntensity: 2.2,
      roughness: 0.16,
    });

    // Left hand: Tactical rugged flashlight
    const lArm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.36), this.sleeveMat);
    lArm.position.set(0, -0.02, 0.12);
    this.flashlightGroup.add(lArm);
    const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 10), skinMat);
    lHand.position.set(0, 0, -0.06);
    this.flashlightGroup.add(lHand);
    const torchBody = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.028, 0.24, 12), gunBodyMat);
    torchBody.rotation.x = Math.PI / 2;
    torchBody.position.set(0, 0.02, -0.1);
    this.flashlightGroup.add(torchBody);
    const torchHead = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.032, 0.06, 12), gunBodyMat);
    torchHead.rotation.x = Math.PI / 2;
    torchHead.position.set(0, 0.02, -0.22);
    this.flashlightGroup.add(torchHead);
    const torchBand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.036, 0.028, 12),
      new THREE.MeshStandardMaterial({ color: 0xf6c879, roughness: 0.3, metalness: 0.5 }),
    );
    torchBand.rotation.x = Math.PI / 2;
    torchBand.position.set(0, 0.02, -0.16);
    this.flashlightGroup.add(torchBand);
    const lens = new THREE.Mesh(
      new THREE.CircleGeometry(0.038, 12),
      new THREE.MeshBasicMaterial({ color: 0xe0f4ff }),
    );
    lens.position.set(0, 0.02, -0.252);
    lens.rotation.y = Math.PI;
    this.flashlightGroup.add(lens);
    this.flashlightGroup.position.set(-0.32, -0.25, -0.45);
    this.scene.add(this.flashlightGroup);

    // Right hand: Electro-Stun Gun
    const rArm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.36), this.sleeveMat);
    rArm.position.set(0, -0.03, 0.14);
    this.stunGunGroup.add(rArm);
    const rHand = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 10), skinMat);
    rHand.position.set(0, -0.02, -0.02);
    this.stunGunGroup.add(rHand);
    const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.1, 0.36), gunBodyMat);
    barrel.position.set(0, 0.05, -0.14);
    this.stunGunGroup.add(barrel);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.16, 0.085), gripMat);
    grip.position.set(0, -0.06, -0.04);
    grip.rotation.x = 0.25;
    this.stunGunGroup.add(grip);
    const plasmaRail = new THREE.Mesh(new THREE.BoxGeometry(0.102, 0.038, 0.22), this.coilMat);
    plasmaRail.position.set(0, 0.085, -0.16);
    this.stunGunGroup.add(plasmaRail);
    const prongL = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.1, 6), this.coilMat);
    prongL.rotation.x = Math.PI / 2;
    prongL.position.set(-0.028, 0.05, -0.35);
    this.stunGunGroup.add(prongL);
    const prongR = prongL.clone();
    prongR.position.x = 0.028;
    this.stunGunGroup.add(prongR);

    this.muzzleFlashLight = new THREE.PointLight(0x38bdf8, 0, 2.5);
    this.muzzleFlashLight.position.set(0, 0.06, -0.45);
    this.stunGunGroup.add(this.muzzleFlashLight);

    this.stunGunGroup.position.set(0.32, -0.24, -0.46);
    this.stunGunGroup.visible = false;
    this.scene.add(this.stunGunGroup);

    // Cradled Oğluş model (shown ONLY in Level 7 while carrying — gun strictly hidden!)
    this.oglusGroup = buildOglusModel();
    this.oglusGroup.scale.setScalar(0.55);
    this.oglusGroup.rotation.set(0.15, Math.PI, 0);
    this.oglusGroup.position.set(0, -0.46, -0.58);
    this.oglusGroup.visible = false;
    this.scene.add(this.oglusGroup);
  }

  setCharacter(charId: CharacterId): void {
    const cfg = CHARACTERS[charId];
    this.sleeveMat.color.setHex(cfg.coatColor);
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  triggerFireRecoil(): void {
    this.recoil = 1.0;
    this.flashTimer = 0.11;
    this.muzzleFlashLight.intensity = 6.5;
  }

  update(dt: number, moveSpeed: number, hasGun: boolean, carryingOglus: boolean, ammo: number): void {
    if (moveSpeed > 0.25) {
      this.bobPhase += dt * (moveSpeed > 5.0 ? 11.5 : 7.8);
    }
    const bobX = Math.cos(this.bobPhase * 0.5) * 0.012 * Math.min(1, moveSpeed / 4.4);
    const bobY = Math.abs(Math.sin(this.bobPhase)) * 0.016 * Math.min(1, moveSpeed / 4.4);

    this.recoil = THREE.MathUtils.damp(this.recoil, 0, 12, dt);
    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
      if (this.flashTimer <= 0) this.muzzleFlashLight.intensity = 0;
    }

    this.coilMat.emissiveIntensity = ammo > 0 ? 2.1 : 0.2;

    // Rule: Carrying Oğluş strictly hides the Stun Gun!
    this.stunGunGroup.visible = hasGun && !carryingOglus;
    this.oglusGroup.visible = carryingOglus;
    this.flashlightGroup.visible = !carryingOglus;

    this.flashlightGroup.position.set(-0.32 + bobX, -0.25 + bobY, -0.45);
    this.stunGunGroup.position.set(0.32 + bobX, -0.24 + bobY, -0.46 + this.recoil * 0.12);
    this.stunGunGroup.rotation.x = this.recoil * 0.28;

    if (carryingOglus) {
      this.oglusGroup.position.set(bobX * 0.7, -0.46 + bobY * 0.8, -0.58);
    }
  }
}
