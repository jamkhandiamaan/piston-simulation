import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CAMERA_PRESETS, type CameraPreset } from './types.ts';

export class CameraController {
  public readonly camera: THREE.PerspectiveCamera;
  public readonly controls: OrbitControls;

  private tweenActive = false;
  private tweenProgress = 0;
  private tweenDuration = 0.75;
  private fromPos = new THREE.Vector3();
  private toPos = new THREE.Vector3();
  private fromTarget = new THREE.Vector3();
  private toTarget = new THREE.Vector3();

  private followPart = false;
  private activePresetId = 1;

  constructor(domElement: HTMLElement, aspect: number) {
    this.camera = new THREE.PerspectiveCamera(44, aspect, 0.1, 100);
    const p1 = CAMERA_PRESETS[0];
    this.camera.position.set(...p1.position);

    this.controls = new OrbitControls(this.camera, domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.48;
    this.controls.minDistance = 1.4;
    this.controls.maxDistance = 24;
    this.controls.target.set(...p1.target);
    this.controls.update();

    // Cancel tween if user manually drags camera
    this.controls.addEventListener('start', () => {
      this.tweenActive = false;
    });
  }

  public isFollowingPart(): boolean {
    return this.followPart;
  }

  public setFollowPart(enabled: boolean): void {
    this.followPart = enabled;
    if (enabled) {
      this.tweenActive = false;
    }
  }

  public getActivePresetId(): number {
    return this.activePresetId;
  }

  public goToPreset(presetId: number): CameraPreset | undefined {
    const preset = CAMERA_PRESETS.find((p) => p.id === presetId);
    if (!preset) return undefined;

    this.activePresetId = presetId;
    this.followPart = false;
    this.fromPos.copy(this.camera.position);
    this.fromTarget.copy(this.controls.target);
    this.toPos.set(...preset.position);
    this.toTarget.set(...preset.target);
    this.tweenProgress = 0;
    this.tweenActive = true;
    return preset;
  }

  public update(dtSec: number, activePartPos: THREE.Vector3 | null): void {
    if (this.followPart && activePartPos) {
      const desiredTarget = new THREE.Vector3(activePartPos.x, 1.15, activePartPos.z);
      const desiredCam = new THREE.Vector3(
        activePartPos.x - 0.6,
        2.6,
        activePartPos.z + 3.4
      );
      const alpha = Math.min(1, dtSec * 5.0);
      this.controls.target.lerp(desiredTarget, alpha);
      this.camera.position.lerp(desiredCam, alpha);
    } else if (this.tweenActive) {
      this.tweenProgress = Math.min(1, this.tweenProgress + dtSec / this.tweenDuration);
      // Smooth cubic easeInOut
      const t =
        this.tweenProgress < 0.5
          ? 4 * this.tweenProgress * this.tweenProgress * this.tweenProgress
          : 1 - Math.pow(-2 * this.tweenProgress + 2, 3) / 2;

      this.camera.position.lerpVectors(this.fromPos, this.toPos, t);
      this.controls.target.lerpVectors(this.fromTarget, this.toTarget, t);

      if (this.tweenProgress >= 1) {
        this.tweenActive = false;
      }
    }

    this.controls.update();
  }

  public resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }
}
