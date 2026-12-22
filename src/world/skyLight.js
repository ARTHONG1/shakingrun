import * as THREE from 'three';
import { smoothstep } from '../noise.js';

// 하늘을 작은 큐브맵으로 찍어 눈·썰매·장식에 되비춘다. 한 프레임에 한 면만 그려 시간대가 바뀌어도 끊기지 않는다.
export function createSkyLight({ renderer, scene, sky, hemi, sun }) {
  const source = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: false });
  const cube = new THREE.CubeCamera(1, 6000, source);
  const room = new THREE.Scene();
  const dome = new THREE.Mesh(sky.mesh.geometry, sky.mesh.material);
  dome.frustumCulled = false;
  room.add(dome);
  const pmrem = new THREE.PMREMGenerator(renderer);
  cube.update(renderer, room);
  const target = pmrem.fromCubemap(source.texture);
  scene.environment = target.texture;
  scene.environmentIntensity = .6;
  let baked = -1, glow = 0, face = 6;

  return {
    // 반구광은 하늘 반사가 맡은 몫만큼 줄인다. daylight가 매 프레임 기본값을 다시 넣은 뒤 호출한다.
    update(progress, level, miracle = 0) {
      const night = smoothstep(.52,.66,progress);
      if (hemi) hemi.intensity *= .22-.06*night;
      // 주변광을 낮춘 만큼 해를 올려 볕과 그늘의 차이를 또렷하게 한다.
      if (sun) sun.intensity *= 1.35-.35*night;
      // 밤에는 주변광을 낮춰 전구와 창문, 오로라가 빛의 주인공이 되게 한다.
      scene.environmentIntensity = .32-.12*night;
      const step = level < 3 ? .02 : .08;
      if (face === 6 && (Math.abs(progress - baked) >= step || Math.abs(miracle - glow) > .3)) {
        baked = progress; glow = miracle; face = 0;
      }
      if (face === 6) return;
      const previous = renderer.getRenderTarget();
      renderer.setRenderTarget(source, face);
      renderer.render(room, cube.children[face]);
      renderer.setRenderTarget(previous);
      if (++face === 6) pmrem.fromCubemap(source.texture, target);
    },
  };
}
