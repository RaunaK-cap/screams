/**
 * The canvas is see-through, so the lettering behind it shows through the glass.
 * Every shader here outputs colour already multiplied by its alpha.
 */
import { SPREAD } from './glass'

const NOISE = /* glsl */ `
float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x),
        mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x),
        mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 p) {
  return noise(p) * 0.55 + noise(p * 2.1 + 5.0) * 0.3 + noise(p * 4.3 + 9.0) * 0.15;
}
`

/** Moves a point from the jar to its place on the page, and back again. */
const FLIGHT = /* glsl */ `
uniform float uTime;
uniform float uShatter;
uniform float uGather;
uniform float uFlow;
uniform float uPower;
uniform float uReduced;
uniform float uFade;
uniform float uScale;
uniform float uCameraDistance;
uniform vec2 uView;
uniform mat3 uPose;
uniform vec3 uOffset;

vec3 atHome(vec3 p) { return uPose * (p * uScale) + uOffset; }

struct Flight { vec3 at; float away; float alpha; };

Flight fly(vec3 home, vec3 target, float seed) {
  // Drifts for as long as it is left alone, wrapping past the page edge.
  float heading = seed * 211.0;
  vec2 velocity = vec2(cos(heading), sin(heading)) * mix(0.008, 0.03, fract(seed * 5.7));
  float spread = ${SPREAD.toFixed(2)};
  target.xy = mod(target.xy + velocity * uFlow + spread, spread * 2.0) - spread;
  target.xy *= uView * (uCameraDistance - target.z) / uCameraDistance;
  target.xy += vec2(sin(uTime * 0.5 + seed * 60.0), cos(uTime * 0.4 + seed * 90.0)) * 0.1;

  Flight flight;
  if (uReduced > 0.5) {
    // Nothing flies: the jar fades out and the pieces fade in where they rest.
    bool returning = uGather > 0.0;
    float clock = returning ? uGather / 1.2 : uShatter / 0.7;
    bool swapped = clock >= 1.0;
    flight.away = returning == swapped ? 0.0 : 1.0;
    flight.alpha = (swapped ? min(1.0, clock - 1.0) : 1.0 - clock) * uFade;
    flight.at = mix(home, target, flight.away);
    return flight;
  }

  float since = max(0.0, uShatter - fract(seed * 3.3) * 0.07);
  float speed = mix(0.7, 2.6, fract(seed * 9.1)) * mix(0.45, 1.35, uPower);
  float travel = 1.0 - exp(-since * speed);
  float landing = mix(1.7, 2.7, fract(seed * 13.7));
  float pull = clamp((uGather - landing + 1.7) / 1.7, 0.0, 1.0);
  pull = pull * pull * pull * (pull * (pull * 6.0 - 15.0) + 10.0);
  flight.away = travel * (1.0 - pull);
  flight.alpha = uFade;

  vec3 p = mix(home, target, travel);
  // A weak blast has no lift, so the pieces sag before they float off.
  p.y -= sin(travel * 3.14159) * (1.0 - uPower) * 1.3;
  p = mix(p, home, pull);
  float swirl = sin(pull * 3.14159) * mix(0.3, 1.0, seed);
  p.xy = mat2(cos(swirl), sin(swirl), -sin(swirl), cos(swirl)) * p.xy;
  flight.at = p;
  return flight;
}
`

const STUDIO = /* glsl */ `
/** Reflections of two tall studio lights. */
float softboxes(vec3 n, vec3 v) {
  vec3 r = reflect(-v, n);
  float tall = smoothstep(-0.75, -0.45, r.y) * (1.0 - smoothstep(0.62, 0.8, r.y));
  float key = smoothstep(-0.9, -0.84, r.x) * (1.0 - smoothstep(-0.62, -0.56, r.x));
  float fill = smoothstep(0.72, 0.76, r.x) * (1.0 - smoothstep(0.84, 0.88, r.x));
  float top = smoothstep(0.8, 0.95, r.y);
  return (key + fill * 0.55) * tall + top * 0.6;
}
`

export const pieceVertex = /* glsl */ `
attribute vec3 aCenter;
attribute vec3 aTarget;
attribute float aSeed;
attribute float aEdge;
attribute float aMain;
attribute float aOrder;
varying vec3 vNormal;
varying vec3 vView;
varying vec2 vUv;
varying float vEdge;
varying float vMain;
varying float vOrder;
varying float vAway;
varying float vAlpha;
${FLIGHT}
mat3 spin(vec3 axis, float angle) {
  float s = sin(angle);
  float c = cos(angle);
  vec3 a = axis * (1.0 - c);
  return mat3(
    a.x * axis.x + c, a.x * axis.y + s * axis.z, a.x * axis.z - s * axis.y,
    a.y * axis.x - s * axis.z, a.y * axis.y + c, a.y * axis.z + s * axis.x,
    a.z * axis.x + s * axis.y, a.z * axis.y - s * axis.x, a.z * axis.z + c);
}
void main() {
  Flight flight = fly(atHome(aCenter), aTarget, aSeed);
  vec3 axis = normalize(vec3(sin(aSeed * 91.0), cos(aSeed * 57.0), sin(aSeed * 33.0) + 0.1));
  float angle = mod(2.0 + aSeed * 3.0 + uFlow * mix(0.15, 0.7, fract(aSeed * 7.3)), 6.28318);
  mat3 turn = spin(axis, angle * flight.away) * uPose;
  vec3 local = turn * ((position - aCenter) * uScale) * mix(1.0, 0.8, flight.away);
  vec4 view = viewMatrix * vec4(flight.at + local, 1.0);
  gl_Position = projectionMatrix * view;
  vNormal = mat3(viewMatrix) * turn * normal;
  vView = -view.xyz;
  vUv = uv;
  vEdge = aEdge;
  vMain = aMain;
  vOrder = aOrder;
  vAway = flight.away;
  // Pieces right in front of the camera would fill the screen.
  vAlpha = flight.alpha * smoothstep(0.8, 2.6, -view.z);
}
`

export const glassFragment = /* glsl */ `
uniform float uCrack;
uniform float uPressure;
uniform float uBack;
uniform vec3 uLight;
uniform vec3 uMistColor;
uniform vec3 uHot;
varying vec3 vNormal;
varying vec3 vView;
varying float vEdge;
varying float vMain;
varying float vOrder;
varying float vAway;
varying float vAlpha;
${STUDIO}
void main() {
  if (vAway < 0.002 ? vMain < 0.5 : vEdge < 0.0) discard;
  float edge = abs(vEdge);
  vec3 v = normalize(vView);
  vec3 n = normalize(vNormal);
  if (dot(n, v) < 0.0) n = -n;
  float rim = pow(1.0 - dot(n, v), 2.4);
  float shine = softboxes(n, v) * mix(0.78, 0.22, uBack);

  // Cracks spread out from the first hit as the pressure climbs.
  float open = max(smoothstep(vOrder - 0.03, vOrder + 0.05, uCrack * 1.1), vAway);
  float width = 0.004 + 0.007 * uCrack;
  float soft = fwidth(edge);
  float line = (1.0 - smoothstep(width, width + soft * 1.5, edge)) * open * step(0.001, max(uCrack, vAway));
  float leak = exp(-edge * 26.0) * open * uPressure * uPressure * (1.0 - vAway);

  vec3 color = mix(uLight, vec3(1.0), 0.55) * (rim * 0.75 + 0.045 + vAway * 0.1);
  // The lights dim as the jar glows, or the two add up to plain white.
  shine *= 1.0 - 0.5 * uPressure * (1.0 - vAway);
  color += vec3(1.0) * shine;
  color += mix(vec3(1.0), uHot, uPressure) * line * mix(0.85, 0.7, vAway);
  color += mix(uMistColor, uHot, 0.6) * leak * 0.45;
  float alpha = clamp(rim * 0.45 + shine * 0.8 + line * 0.7 + 0.03, 0.0, 1.0);
  gl_FragColor = vec4(color, alpha) * vAlpha * mix(1.0, 0.55, uBack * (1.0 - vAway));
}
`

export const labelFragment = /* glsl */ `
uniform sampler2D uLabel;
uniform float uCrack;
uniform float uPressure;
uniform vec3 uHot;
varying vec3 vNormal;
varying vec3 vView;
varying vec2 vUv;
varying float vEdge;
varying float vMain;
varying float vOrder;
varying float vAway;
varying float vAlpha;
void main() {
  if (vAway < 0.002 ? vMain < 0.5 : vEdge < 0.0) discard;
  float edge = abs(vEdge);
  vec3 v = normalize(vView);
  vec3 n = normalize(vNormal);
  bool back = dot(n, v) < 0.0;
  if (back) n = -n;
  float light = 0.62 + 0.4 * max(0.0, dot(n, normalize(vec3(-0.5, 0.6, 0.9))));
  vec4 paper = texture2D(uLabel, vUv);
  if (paper.a < 0.5) discard;
  vec3 color = (back ? vec3(0.86, 0.8, 0.74) : paper.rgb) * light;
  // Paper tears later than the glass behind it cracks.
  float torn = smoothstep(vOrder + 0.25, vOrder + 0.4, uCrack * 1.25) * (1.0 - vAway);
  float line = 1.0 - smoothstep(0.004, 0.004 + fwidth(edge) * 1.5, edge);
  color = mix(color, uHot, line * torn * uPressure);
  gl_FragColor = vec4(color, 1.0) * vAlpha;
}
`

export const lidVertex = /* glsl */ `
varying vec3 vNormal;
varying vec3 vView;
varying vec3 vObject;
void main() {
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  vNormal = normalMatrix * normal;
  vView = -view.xyz;
  vObject = position;
  gl_Position = projectionMatrix * view;
}
`

export const lidFragment = /* glsl */ `
uniform vec3 uLid;
uniform float uLidAlpha;
varying vec3 vNormal;
varying vec3 vView;
varying vec3 vObject;
${STUDIO}
void main() {
  vec3 v = normalize(vView);
  vec3 n = normalize(vNormal);
  bool inside = dot(n, v) < 0.0;
  if (inside) n = -n;
  float side = 1.0 - smoothstep(0.1, 0.15, abs(vObject.y + 0.02));
  float ridge = sin(atan(vObject.x, vObject.z) * 64.0);
  float light = 0.5 + 0.5 * max(0.0, dot(n, normalize(vec3(-0.5, 0.7, 0.8))));
  light *= 1.0 + ridge * 0.13 * side;
  vec3 color = uLid * light * (inside ? 0.55 : 1.0);
  color += softboxes(n, v) * 0.4 * (inside ? 0.2 : 1.0);
  color *= 1.0 - 0.35 * pow(1.0 - dot(n, v), 3.0);
  gl_FragColor = vec4(min(color, vec3(1.0)), 1.0) * uLidAlpha;
}
`

export const mistVertex = /* glsl */ `
uniform float uScale;
uniform float uPuff;
uniform mat3 uPose;
uniform vec3 uOffset;
varying vec3 vObject;
varying float vFacing;
void main() {
  vObject = position;
  vec3 p = uPose * (position * uScale * (1.0 + uPuff * 1.6)) + uOffset;
  vec4 view = viewMatrix * vec4(p, 1.0);
  vFacing = dot(normalize(mat3(viewMatrix) * uPose * normal), normalize(-view.xyz));
  gl_Position = projectionMatrix * view;
}
`

export const mistFragment = /* glsl */ `
uniform float uSwirl;
uniform float uPressure;
uniform float uPuff;
uniform float uMistAlpha;
uniform vec3 uMistColor;
uniform vec3 uHot;
varying vec3 vObject;
varying float vFacing;
${NOISE}
void main() {
  float turn = uSwirl * 0.8 + vObject.y * 0.9;
  vec3 p = vObject;
  p.xz = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * p.xz;
  float cloud = fbm(p * 1.7 + vec3(0.0, -uSwirl * 0.7, 0.0));
  float curl = fbm(p * 2.6 + cloud * 2.4 + vec3(0.0, -uSwirl, 3.0));
  float height = mix(-1.05, 2.1, uPressure);
  float body = smoothstep(-0.35, 0.55, height - vObject.y + (cloud - 0.5) * 1.7);
  float wisps = smoothstep(0.32, 0.72, curl);
  // Thick in the middle and thin at the sides, like something with depth.
  float depth = smoothstep(0.0, 0.7, vFacing);
  float alpha = body * mix(0.25, 1.0, wisps) * depth * mix(0.72, 0.92, uPressure);
  vec3 color = mix(uMistColor, uHot, wisps * wisps * mix(0.35, 0.75, uPressure));
  alpha *= uMistAlpha * exp(-uPuff * 7.0);
  gl_FragColor = vec4(color * alpha, alpha);
}
`

export const glitterVertex = /* glsl */ `
attribute vec3 aTarget;
attribute float aSeed;
uniform float uPixelRatio;
varying float vAlpha;
varying float vAngle;
varying float vTint;
${FLIGHT}
void main() {
  Flight flight = fly(atHome(position), aTarget, aSeed);
  vec4 view = viewMatrix * vec4(flight.at, 1.0);
  gl_Position = projectionMatrix * view;
  float size = 2.4 + pow(fract(aSeed * 17.3), 5.0) * 9.0;
  gl_PointSize = min(size * uPixelRatio * uCameraDistance / max(0.6, -view.z), 22.0 * uPixelRatio);
  vAngle = aSeed * 40.0 + uTime * mix(-0.9, 0.9, fract(aSeed * 3.7));
  // Splinters catch the light only now and then.
  float glint = pow(0.5 + 0.5 * sin(uTime * (0.7 + fract(aSeed * 8.1) * 1.6) + aSeed * 100.0), 5.0);
  float fresh = 0.55 * smoothstep(0.0, 0.35, uShatter) * exp(-uShatter * 0.9);
  // About half settle out of sight once the page has calmed down.
  float stays = step(0.5, fract(aSeed * 23.9));
  float calm = 1.0 - smoothstep(4.0, 12.0, uShatter) * (1.0 - stays) * (1.0 - smoothstep(0.0, 0.8, uGather));
  vAlpha = (0.2 + 0.8 * max(glint, fresh)) * calm * flight.alpha * smoothstep(0.0, 0.06, flight.away);
  vTint = fract(aSeed * 5.3);
}
`

export const glitterFragment = /* glsl */ `
uniform vec3 uMistColor;
uniform vec3 uHot;
varying float vAlpha;
varying float vAngle;
varying float vTint;
void main() {
  if (vAlpha <= 0.003) discard;
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  p = mat2(cos(vAngle), sin(vAngle), -sin(vAngle), cos(vAngle)) * p;
  // A thin three-sided splinter.
  p.x *= 1.5 + vTint;
  float d = max(abs(p.x) * 0.866 + p.y * 0.5, -p.y) - 0.45;
  float shape = 1.0 - smoothstep(-0.05, 0.12, d);
  vec3 color = mix(vec3(1.0), mix(uMistColor, uHot, vTint), 0.45);
  float alpha = shape * vAlpha;
  gl_FragColor = vec4(color * alpha, alpha * 0.6);
}
`

export const planeVertex = /* glsl */ `
varying vec2 vPlane;
void main() {
  vPlane = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

/** One soft bloom and a ring of air. It fades once and never flickers. */
export const bloomFragment = /* glsl */ `
uniform float uShatter;
uniform float uPower;
uniform float uPressure;
uniform float uBloom;
uniform vec3 uHot;
uniform vec3 uMistColor;
varying vec2 vPlane;
void main() {
  float d = length(vPlane);
  float glow = exp(-d * 7.0) * smoothstep(1.0, 0.5, d);
  float radius = 1.0 - exp(-uShatter * 2.6);
  float ring = exp(-pow((d - radius) * 26.0, 2.0)) * exp(-uShatter * 3.2) * uPower;
  float edge = smoothstep(1.0, 0.85, d);
  vec3 color = mix(uMistColor, uHot, 0.6) * glow * uBloom + uHot * ring * 0.6 * edge * step(0.001, uShatter);
  gl_FragColor = vec4(color, max(glow * uBloom, 0.0) * 0.5);
}
`

export const shadowFragment = /* glsl */ `
uniform vec3 uDeep;
uniform float uShadow;
varying vec2 vPlane;
void main() {
  float alpha = pow(max(0.0, 1.0 - length(vPlane)), 1.6) * 0.75 * uShadow;
  gl_FragColor = vec4(uDeep * alpha, alpha);
}
`
