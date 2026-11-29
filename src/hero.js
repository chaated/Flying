// The flyer: a retro rocket-pack astronaut. Finned bullet helmet with an
// iridescent visor, pearl suit with neon trim, twin chrome rockets with
// animated plasma jets. Fully procedural with a jointed rig, posed every
// frame from the flight state (hover / cruise / turn / brake / surge).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { U, COMMON } from './shaders.js';

const lerp = THREE.MathUtils.lerp;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));

// A small neon "studio" to reflect in the chrome, visor and suit.
function makeHeroEnv(renderer) {
  const scene = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 vD;
      vec3 pal(float t){ return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67))); }
      void main(){
        vec3 d = normalize(vD);
        vec3 c = mix(vec3(0.03, 0.0, 0.07), vec3(0.35, 0.1, 0.6), smoothstep(-0.3, 0.8, d.y));
        c += pal(atan(d.z, d.x) * 0.3 + d.y) * pow(max(0.0, 1.0 - abs(d.y - 0.1) * 4.0), 3.0) * 1.6;  // neon horizon band
        c += vec3(1.0, 0.9, 1.0) * pow(max(dot(d, normalize(vec3(0.4, 0.8, 0.3))), 0.0), 40.0) * 6.0;    // key light
        c += vec3(0.2, 1.0, 0.9) * pow(max(dot(d, normalize(vec3(-0.6, 0.2, -0.7))), 0.0), 20.0) * 3.0; // cyan rim
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), mat));
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(scene, 0).texture;
  pmrem.dispose();
  return tex;
}

function flameMaterial(hueOffset) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { ...U, uPower: { value: 1 }, uHueOff: { value: hueOffset } },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position,1.0);
        vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `${COMMON}
      uniform float uPower; uniform float uHueOff;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){
        float along = vUv.y;                            // 0 at nozzle, 1 at tip
        float n = vnoise(vec3(vUv.x * 10.0, along * 6.0 - uTime * 18.0, uTime * 3.0));
        float edge = pow(abs(dot(normalize(vN), vV)), 1.5);   // brighter through the middle
        float a = (1.0 - along) * (0.55 + 0.6 * n) * edge;
        vec3 core = vec3(1.0, 0.95, 1.0);
        vec3 col = mix(core, pal(0.5 + uHueOff + along * 0.6 + uTime * 0.2), smoothstep(0.0, 0.35, along));
        gl_FragColor = vec4(col * a * (0.55 + 0.45 * uPower), 1.0);
      }`,
  });
}

export function createHero(scene, renderer) {
  const env = makeHeroEnv(renderer);

  // ---- Materials
  const suit = new THREE.MeshPhysicalMaterial({
    color: 0xb4aac6, roughness: 0.42, metalness: 0.05, clearcoat: 0.5, clearcoatRoughness: 0.35,
    sheen: 0.6, sheenColor: new THREE.Color(0xb04aa8), sheenRoughness: 0.5, envMap: env, envMapIntensity: 0.45,
  });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b1328, roughness: 0.55, metalness: 0.3, envMap: env });
  const chrome = new THREE.MeshPhysicalMaterial({
    color: 0xd8ccff, metalness: 1, roughness: 0.14, envMap: env, envMapIntensity: 0.9,
    iridescence: 1, iridescenceIOR: 1.6, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 650,
  });
  const brass = new THREE.MeshPhysicalMaterial({ color: 0xe0a24a, metalness: 1, roughness: 0.28, envMap: env, envMapIntensity: 0.8 });
  const visorMat = new THREE.MeshPhysicalMaterial({
    color: 0xffa040, metalness: 1, roughness: 0.05, envMap: env, envMapIntensity: 1.3,
    iridescence: 1, iridescenceIOR: 2.0, iridescenceThicknessMinimum: 250, iridescenceThicknessMaximum: 900,
    emissive: new THREE.Color(0xff3ad0), emissiveIntensity: 0.25,
  });
  const neonA = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 2.6, 2.4) });  // cyan
  const neonB = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.3, 2.2) });  // magenta
  const blink = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.4, 0.2) });

  const mesh = (geo, mat, parent, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const capsule = (r, len) => new THREE.CapsuleGeometry(r, len, 6, 14);
  const ring = (r, t) => new THREE.TorusGeometry(r, t, 8, 28).rotateX(Math.PI / 2);

  // ---- Rig. `root` is oriented by the player (yaw/pitch/roll); `body` leans
  // between upright (hover) and horizontal (flight). Built standing, facing -Z.
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const rig = new THREE.Group();
  rig.position.y = -0.32;          // rotate around the chest, not the feet
  body.add(rig);

  // Torso
  const torso = new THREE.Group();
  rig.add(torso);
  mesh(new RoundedBoxGeometry(0.5, 0.42, 0.32, 4, 0.12), suit, torso, 0, 0.42, 0);
  mesh(new RoundedBoxGeometry(0.42, 0.26, 0.26, 4, 0.1), suit, torso, 0, 0.12, 0);
  mesh(ring(0.2, 0.035), neonA, torso, 0, 0.0, 0).scale.set(1.15, 1, 0.75);         // glowing belt
  mesh(new RoundedBoxGeometry(0.28, 0.18, 0.06, 3, 0.025), dark, torso, 0, 0.45, -0.165); // chest panel
  const buttons = [];
  [[-0.08, 0xff3ad0], [0, 0x40fff0], [0.08, 0xffd23a]].forEach(([x, hex], i) => {
    const b = mesh(new THREE.SphereGeometry(0.022, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(2.5) }), torso, x, 0.47, -0.2);
    b.userData.phase = i * 2.1;
    buttons.push(b);
  });
  mesh(new THREE.BoxGeometry(0.2, 0.02, 0.01), neonB, torso, 0, 0.39, -0.197);
  // Collar ring
  mesh(ring(0.15, 0.035), brass, torso, 0, 0.66, 0);

  // Helmet: bullet shape with a dorsal fin and a big visor.
  const head = new THREE.Group();
  head.position.set(0, 0.86, 0);
  torso.add(head);
  const helmetProfile = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const y = -0.2 + t * 0.44;
    const r = 0.205 * Math.sqrt(Math.max(0, 1 - Math.pow((y - 0.0) / 0.26, 2))) * (1 + (1 - t) * 0.05);
    helmetProfile.push(new THREE.Vector2(Math.max(r, 0.0001), y));
  }
  const helmet = mesh(new THREE.LatheGeometry(helmetProfile, 32), brass, head);
  helmet.scale.set(1, 1, 1.12);
  const finShape = new THREE.Shape();
  finShape.moveTo(-0.24, 0.0); finShape.quadraticCurveTo(-0.05, 0.2, 0.2, 0.06); finShape.lineTo(0.24, -0.08); finShape.lineTo(-0.2, -0.05);
  const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.03, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2 });
  finGeo.translate(0, 0, -0.015).rotateY(Math.PI / 2);
  const fin = mesh(finGeo, chrome, head, 0, 0.2, 0.02);
  const finStrip = mesh(new THREE.BoxGeometry(0.012, 0.012, 0.38), neonB, head, 0, 0.29, 0.0);
  finStrip.rotation.x = 0.25;
  const visor = mesh(new THREE.SphereGeometry(0.2, 32, 16, Math.PI * 1.12, Math.PI * 0.76, Math.PI * 0.32, Math.PI * 0.36), visorMat, head, 0, -0.005, -0.012);
  visor.scale.set(1.03, 1, 1.14);
  for (const sx of [-1, 1]) {
    const ear = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 20).rotateZ(Math.PI / 2), chrome, head, sx * 0.205, -0.01, 0.0);
    mesh(new THREE.TorusGeometry(0.045, 0.008, 6, 20).rotateY(Math.PI / 2), neonA, ear, sx * 0.027, 0, 0);
  }
  // Antenna with blinking tip.
  const ant = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.3, 6), dark, head, 0.17, 0.2, 0.07);
  ant.rotation.z = -0.35;
  const antTip = mesh(new THREE.SphereGeometry(0.02, 8, 6), blink, ant, 0, 0.16, 0);

  // Jetpack: back plate + twin rockets with fins and bell nozzles.
  const pack = new THREE.Group();
  pack.position.set(0, 0.34, 0.24);
  torso.add(pack);
  mesh(new RoundedBoxGeometry(0.4, 0.5, 0.12, 4, 0.05), dark, pack, 0, 0.02, -0.04);
  mesh(new THREE.BoxGeometry(0.3, 0.02, 0.02), neonA, pack, 0, 0.12, 0.025);
  const nozzles = [];
  const flames = [];
  const noseProfile = [new THREE.Vector2(0.085, 0), new THREE.Vector2(0.08, 0.06), new THREE.Vector2(0.06, 0.13), new THREE.Vector2(0.03, 0.18), new THREE.Vector2(0.0001, 0.2)];
  const bellProfile = [new THREE.Vector2(0.05, 0), new THREE.Vector2(0.065, -0.04), new THREE.Vector2(0.09, -0.1), new THREE.Vector2(0.1, -0.12)];
  for (const sx of [-1, 1]) {
    const rocket = new THREE.Group();
    rocket.position.set(sx * 0.13, 0, 0.08);
    pack.add(rocket);
    mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.5, 24), chrome, rocket, 0, 0.05, 0);
    mesh(new THREE.LatheGeometry(noseProfile, 24), brass, rocket, 0, 0.3, 0);
    mesh(ring(0.088, 0.012), neonB, rocket, 0, 0.2, 0);
    mesh(ring(0.088, 0.012), neonA, rocket, 0, -0.1, 0);
    // Fins
    const finS = new THREE.Shape();
    finS.moveTo(0, 0); finS.lineTo(0.1, -0.08); finS.lineTo(0.1, -0.18); finS.lineTo(0, -0.14);
    const fg = new THREE.ExtrudeGeometry(finS, { depth: 0.012, bevelEnabled: false }).translate(0.08, 0, -0.006);
    for (let k = 0; k < 3; k++) {
      const f = mesh(fg, brass, rocket, 0, -0.06, 0);
      f.rotation.y = sx * (Math.PI * 0.5) + (k - 1) * (Math.PI * 0.6);
    }
    mesh(new THREE.LatheGeometry(bellProfile, 24), dark, rocket, 0, -0.2, 0);
    const glow = mesh(new THREE.CircleGeometry(0.085, 20).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.6, 2.6) }), rocket, 0, -0.29, 0);
    const nozzle = new THREE.Object3D();
    nozzle.position.set(0, -0.32, 0);
    rocket.add(nozzle);
    nozzles.push(nozzle);
    // Flames: core + outer plume, pointing down the body (-Y).
    const fl = new THREE.Group();
    fl.position.set(0, -0.31, 0);
    rocket.add(fl);
    // Wide end at the nozzle (y=0, uv.y=0), tip pointing down the body (y=-1, uv.y=1).
    const plumeGeo = new THREE.ConeGeometry(0.1, 1, 20, 1, true).rotateX(Math.PI).translate(0, -0.5, 0);
    const outer = new THREE.Mesh(plumeGeo, flameMaterial(sx * 0.1));
    const core = new THREE.Mesh(plumeGeo, flameMaterial(0.5 + sx * 0.1));
    core.scale.set(0.5, 0.6, 0.5);
    fl.add(outer, core);
    flames.push({ group: fl, outer, core, glow });
  }

  // Limbs
  function limb(parent, x, y, upperLen, lowerLen, r, isLeg) {
    const joint = new THREE.Group();
    joint.position.set(x, y, 0);
    parent.add(joint);
    mesh(new THREE.SphereGeometry(r * 1.25, 14, 10), isLeg ? suit : dark, joint);
    mesh(capsule(r, upperLen - r * 2), suit, joint, 0, -upperLen / 2, 0);
    const lower = new THREE.Group();
    lower.position.y = -upperLen;
    joint.add(lower);
    mesh(new THREE.SphereGeometry(r * 1.15, 12, 10), dark, lower);
    mesh(capsule(r * 0.92, lowerLen - r * 2), suit, lower, 0, -lowerLen / 2, 0);
    // Cuff with neon ring
    mesh(new THREE.CylinderGeometry(r * 1.25, r * 1.1, 0.08, 16), isLeg ? brass : chrome, lower, 0, -lowerLen * 0.78, 0);
    mesh(ring(r * 1.27, 0.008), isLeg ? neonB : neonA, lower, 0, -lowerLen * 0.72, 0);
    const end = new THREE.Group();
    end.position.y = -lowerLen;
    lower.add(end);
    if (isLeg) {
      mesh(new RoundedBoxGeometry(0.15, 0.12, 0.26, 3, 0.05), dark, end, 0, -0.02, -0.05);
      mesh(new THREE.BoxGeometry(0.12, 0.012, 0.22), neonA, end, 0, -0.085, -0.05);
    } else {
      mesh(new THREE.SphereGeometry(r * 1.2, 12, 10), dark, end, 0, -0.02, 0);
    }
    return { joint, lower };
  }
  const armL = limb(torso, -0.32, 0.56, 0.3, 0.28, 0.06, false);
  const armR = limb(torso, 0.32, 0.56, 0.3, 0.28, 0.06, false);
  const legL = limb(rig, -0.12, -0.02, 0.42, 0.42, 0.075, true);
  const legR = limb(rig, 0.12, -0.02, 0.42, 0.42, 0.075, true);
  // Shoulder pads
  for (const [sx, arm] of [[-1, armL], [1, armR]]) {
    const pad = mesh(new THREE.SphereGeometry(0.1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), brass, arm.joint, 0, 0.02, 0);
    pad.scale.set(1.1, 0.8, 1.1);
    mesh(ring(0.1, 0.008), neonB, arm.joint, 0, 0.02, 0).scale.set(1.1, 1, 1.1);
  }

  // Jet light that washes the suit with flame colour.
  const jetLight = new THREE.PointLight(0xff60f0, 2, 3.5, 1.5);
  jetLight.position.set(0, -0.2, 0.3);
  rig.add(jetLight);

  root.scale.setScalar(1.7);
  root.traverse((o) => { o.frustumCulled = false; });
  scene.add(root);

  // ---- Animation state
  const pose = {
    lean: 0, flare: 0, bob: 0,
    armLx: 0, armLz: -0.3, armRx: 0, armRz: 0.3, elbowL: 0.3, elbowR: 0.3,
    legLx: 0, legRx: 0, legLz: -0.05, legRz: 0.05, kneeL: -0.2, kneeR: -0.2,
    headX: 0, headY: 0, power: 0.4,
  };
  let t = 0;
  const flameCol = new THREE.Color();

  function update(dt, s, input) {
    t += dt;
    const fly = THREE.MathUtils.smoothstep(s.speed, 15, 140);
    const fast = THREE.MathUtils.smoothstep(s.speed, 250, 900);
    const turn = THREE.MathUtils.clamp(s.yawRate * 0.5, -1, 1);
    const brake = input.brake ? 1 : 0;
    const surge = s.surgeKick;
    const k = 7;

    // Whole-body lean: upright in a hover, flat in flight, flares up to brake.
    pose.lean = damp(pose.lean, fly * (Math.PI / 2 - 0.12) - brake * fly * 0.55 - input.vert * 0.25 * (1 - fly), 4, dt);
    pose.bob = damp(pose.bob, (1 - fly) * Math.sin(t * 2.2) * 0.12, 6, dt);
    body.rotation.set(-pose.lean, 0, -input.strafe * 0.35 * (1 - fly * 0.5));
    body.position.y = pose.bob;

    // Arms: out for balance when hovering, tucked along the body in flight,
    // fist thrust forward on Surge, flung outward on the outside of turns.
    const hoverArm = 0.25 + Math.sin(t * 1.7) * 0.08;
    const flyArmL = 0.15 + Math.max(0, turn) * 0.5;
    const flyArmR = 0.15 + Math.max(0, -turn) * 0.5;
    pose.armLz = damp(pose.armLz, -lerp(0.75 + Math.sin(t * 1.3) * 0.1, flyArmL, fly), k, dt);
    pose.armRz = damp(pose.armRz, lerp(0.75 + Math.sin(t * 1.5 + 1) * 0.1, flyArmR, fly), k, dt);
    pose.armLx = damp(pose.armLx, lerp(hoverArm, -0.1 - fast * 0.15, fly) + brake * 0.8, k, dt);
    pose.armRx = damp(pose.armRx, lerp(hoverArm, -0.1 - fast * 0.15, fly) + brake * 0.8 + surge * Math.PI * 0.95, 12, dt);
    pose.elbowL = damp(pose.elbowL, lerp(0.6, 0.15, fly) + brake * 0.5, k, dt);
    pose.elbowR = damp(pose.elbowR, lerp(0.6, 0.15, fly) * (1 - surge), k, dt);
    armL.joint.rotation.set(pose.armLx, 0, pose.armLz);
    armR.joint.rotation.set(pose.armRx, 0, pose.armRz);
    armL.lower.rotation.x = pose.elbowL;
    armR.lower.rotation.x = pose.elbowR;

    // Legs: lazy kicking in a hover, trailing straight at speed, swinging
    // wide against the turn, swinging forward when braking.
    const kick = (1 - fly) * 0.35 + fly * (0.04 + fast * 0.02);
    const kf = lerp(2.4, 9, fly);
    pose.legLx = damp(pose.legLx, Math.sin(t * kf) * kick + brake * 0.7 + (1 - fly) * 0.15, k, dt);
    pose.legRx = damp(pose.legRx, Math.sin(t * kf + Math.PI) * kick + brake * 0.7 + (1 - fly) * 0.1, k, dt);
    pose.legLz = damp(pose.legLz, -0.06 - fly * 0.02 + turn * 0.35 * fly, 5, dt);
    pose.legRz = damp(pose.legRz, 0.06 + fly * 0.02 + turn * 0.35 * fly, 5, dt);
    pose.kneeL = damp(pose.kneeL, -lerp(0.45 + Math.sin(t * kf) * 0.2, 0.1, fly) - brake * 0.6, k, dt);
    pose.kneeR = damp(pose.kneeR, -lerp(0.35 + Math.sin(t * kf + 2) * 0.2, 0.1, fly) - brake * 0.6, k, dt);
    legL.joint.rotation.set(pose.legLx, 0, pose.legLz);
    legR.joint.rotation.set(pose.legRx, 0, pose.legRz);
    legL.lower.rotation.x = pose.kneeL;
    legR.lower.rotation.x = pose.kneeR;

    // Head: looks "up" toward where we're going when flat out, glances into turns.
    pose.headX = damp(pose.headX, fly * 0.9 - brake * 0.3, 5, dt);
    pose.headY = damp(pose.headY, turn * 0.5, 5, dt);
    head.rotation.set(pose.headX, pose.headY, 0);

    // Jets.
    const thrust = Math.max(input.throttle ? 0.8 : 0.35, fast * 1.2) + Math.abs(input.vert) * 0.3;
    pose.power = damp(pose.power, thrust + surge * 2.5, 10, dt);
    flames.forEach((f, i) => {
      const flick = 1 + Math.sin(t * 47 + i * 3) * 0.06 + Math.sin(t * 31 + i) * 0.05;
      const len = (0.45 + pose.power * 1.3) * flick;
      f.outer.scale.set(1 + pose.power * 0.35, len, 1 + pose.power * 0.35);
      f.core.scale.set(0.5, len * 0.55, 0.5);
      f.outer.material.uniforms.uPower.value = pose.power;
      f.core.material.uniforms.uPower.value = pose.power;
      flameCol.setHSL((0.85 + t * 0.05) % 1, 1, 0.6).multiplyScalar(1.0 + pose.power * 0.8);
      f.glow.material.color.copy(flameCol);
    });
    jetLight.intensity = 1 + pose.power * 2.5;
    jetLight.color.setHSL((0.85 + t * 0.05) % 1, 1, 0.6);

    // Little lights.
    visorMat.emissive.setHSL((t * 0.07) % 1, 1, 0.5);
    visorMat.emissiveIntensity = 0.2 + fast * 0.4 + surge * 0.8;
    blink.color.setRGB(Math.sin(t * 6) > 0.6 ? 4 : 0.2, 0.4, 0.2);
    buttons.forEach((b) => b.scale.setScalar(0.8 + 0.4 * (0.5 + 0.5 * Math.sin(t * 4 + b.userData.phase))));
    neonA.color.setHSL((0.5 + Math.sin(t * 0.7) * 0.08 + 1) % 1, 1, 0.5).multiplyScalar(1.9);
    neonB.color.setHSL((0.88 + Math.sin(t * 0.9) * 0.06 + 1) % 1, 1, 0.55).multiplyScalar(1.9);
    // So nozzle positions (for contrails) are current this frame, not last frame.
    root.updateMatrixWorld(true);
  }

  const tmpV = new THREE.Vector3();
  return {
    root, update,
    // World positions of the two rocket nozzles (for contrails).
    nozzleWorld: (i, out = tmpV) => nozzles[i].getWorldPosition(out),
  };
}
