import * as THREE from 'three';
import { CHARACTERS, CharacterId } from '../config/constants';

/**
 * AI Co-op Partner (Fadime if player picks Yılmaz, Yılmaz if player picks Fadime).
 * Carries contrasting flashlight (warm 4800K / cool 6200K) and floats a readable badge.
 */
export class PartnerAI {
  readonly group = new THREE.Group();
  private readonly bodyMat: THREE.MeshStandardMaterial;
  private readonly light: THREE.SpotLight;
  private readonly lightTarget = new THREE.Object3D();
  private readonly beamMesh: THREE.Mesh;
  private readonly nameSprite: THREE.Sprite;
  private readonly contactShadow: THREE.Mesh;
  private walkPhase = 0;
  private partnerId: CharacterId = 'fadime';
  private assistCooldown = 0;
  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor(contactShadowTex: THREE.Texture) {
    this.group.name = 'CoopPartner';

    this.bodyMat = new THREE.MeshStandardMaterial({ color: 0x6b4752, roughness: 0.65, metalness: 0.08 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c7a5, roughness: 0.62 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x3b2a22, roughness: 0.85 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x263238, roughness: 0.72 });
    this.disposables.push(this.bodyMat, skinMat, hairMat, darkMat);

    // Contact shadow
    const shGeo = new THREE.CircleGeometry(0.55, 16);
    const shMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    });
    this.contactShadow = new THREE.Mesh(shGeo, shMat);
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.y = 0.02;
    this.group.add(this.contactShadow);
    this.disposables.push(shGeo, shMat);

    // Stylized spouse silhouette
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.55, 5, 10), this.bodyMat);
    torso.position.y = 1.05;
    this.group.add(torso);
    const legL = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.45, 4, 8), darkMat);
    legL.position.set(-0.12, 0.38, 0);
    this.group.add(legL);
    const legR = legL.clone();
    legR.position.x = 0.12;
    this.group.add(legR);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 12), skinMat);
    head.position.y = 1.56;
    this.group.add(head);
    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(0.20, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
      hairMat,
    );
    hair.position.set(0, 1.59, -0.02);
    this.group.add(hair);

    // Partner flashlight beam cone
    const coneGeo = new THREE.ConeGeometry(0.85, 4.8, 12, 1, true);
    coneGeo.translate(0, -2.4, 0);
    coneGeo.rotateX(-Math.PI / 2);
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0xfff4db,
      transparent: true,
      opacity: 0.11,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.beamMesh = new THREE.Mesh(coneGeo, coneMat);
    this.beamMesh.position.set(0.22, 1.16, 0.2);
    this.group.add(this.beamMesh);
    this.disposables.push(coneGeo, coneMat);

    this.light = new THREE.SpotLight(0xfff4db, 1.8, 16, Math.PI / 4.2, 0.55, 1.5);
    this.light.position.set(0.22, 1.2, 0.25);
    this.lightTarget.position.set(0.22, 1.0, 6.0);
    this.group.add(this.light, this.lightTarget);
    this.light.target = this.lightTarget;

    // Name badge sprite above head
    const spriteMat = new THREE.SpriteMaterial({ transparent: true, depthTest: false });
    this.nameSprite = new THREE.Sprite(spriteMat);
    this.nameSprite.position.set(0, 2.08, 0);
    this.nameSprite.scale.set(1.3, 0.36, 1);
    this.group.add(this.nameSprite);
    this.disposables.push(spriteMat);

    this.setCharacter('fadime');
  }

  setCharacter(partnerId: CharacterId): void {
    this.partnerId = partnerId;
    const cfg = CHARACTERS[partnerId];
    this.bodyMat.color.setHex(cfg.coatColor);
    this.light.color.setHex(cfg.lightHex);
    (this.beamMesh.material as THREE.MeshBasicMaterial).color.setHex(cfg.lightHex);

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 72;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'rgba(7, 25, 23, 0.84)';
    ctx.beginPath();
    ctx.roundRect(12, 8, 232, 56, 28);
    ctx.fill();
    ctx.strokeStyle = cfg.accentHex;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cfg.name, 128, 37);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = this.nameSprite.material as THREE.SpriteMaterial;
    if (mat.map) mat.map.dispose();
    mat.map = tex;
    mat.needsUpdate = true;
  }

  reset(pos: THREE.Vector3, playerChar: CharacterId): void {
    this.partnerId = playerChar === 'yilmaz' ? 'fadime' : 'yilmaz';
    this.setCharacter(this.partnerId);
    this.group.position.copy(pos);
    this.assistCooldown = 3.0;
  }

  update(
    dt: number,
    playerPos: THREE.Vector3,
    monsterPos: THREE.Vector3,
    carryingOglus: boolean,
    onAssistStun: () => void,
  ): void {
    this.assistCooldown = Math.max(0, this.assistCooldown - dt);

    // Stay slightly beside and behind player like a supportive co-op partner
    const targetX = playerPos.x + 1.55;
    const targetZ = playerPos.z + 1.25;
    const dx = targetX - this.group.position.x;
    const dz = targetZ - this.group.position.z;
    const dist = Math.hypot(dx, dz);

    if (dist > 0.65) {
      const moveSpeed = Math.min(5.6, dist * 2.2);
      this.group.position.x += (dx / dist) * moveSpeed * dt;
      this.group.position.z += (dz / dist) * moveSpeed * dt;
      this.walkPhase += dt * 7.5;
      this.group.position.y = playerPos.y + Math.abs(Math.sin(this.walkPhase)) * 0.05;
    } else {
      this.group.position.y = THREE.MathUtils.damp(this.group.position.y, playerPos.y, 8, dt);
    }

    // Point flashlight toward the monster when carrying Oğluş, else forward with player
    const lookX = carryingOglus ? monsterPos.x : playerPos.x;
    const lookZ = carryingOglus ? monsterPos.z : playerPos.z - 4;
    const yaw = Math.atan2(lookX - this.group.position.x, lookZ - this.group.position.z);
    this.group.rotation.y = THREE.MathUtils.damp(this.group.rotation.y, yaw, 6, dt);

    // In Level 7 while player carries Oğluş, partner steps up with protective Stun Gun assist!
    if (carryingOglus && this.assistCooldown <= 0) {
      const mDist = Math.hypot(monsterPos.x - this.group.position.x, monsterPos.z - this.group.position.z);
      if (mDist < 12.0 && mDist > 1.8) {
        this.assistCooldown = 11.0;
        onAssistStun();
      }
    }
  }

  getPartnerId(): CharacterId {
    return this.partnerId;
  }

  dispose(): void {
    const mat = this.nameSprite.material as THREE.SpriteMaterial;
    if (mat.map) mat.map.dispose();
    this.disposables.forEach((d) => d.dispose());
  }
}
