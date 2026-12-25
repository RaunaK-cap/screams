import {
  AddEquation,
  BackSide,
  type BufferGeometry,
  type CanvasTexture,
  CustomBlending,
  DoubleSide,
  Euler,
  FrontSide,
  Matrix3,
  Matrix4,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  Scene,
  ShaderMaterial,
  type Side,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'
import { camera as cameraConfig, GATHER_SECONDS, halfHeight, jarScale } from '../lib/layout'
import { type Theme, toRgb } from '../lib/themes'
import { createGlitter, createLid, createMist, createPieces, LID_HEIGHT } from './glass'
import { createLabelTexture, drawLabel } from './label'
import * as shaders from './shaders'

/** A shatter clock value at which every piece has long since arrived. */
const LONG_SCATTERED = 60
const LID_LANDS = 2.75

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const clamp01 = (t: number) => Math.min(1, Math.max(0, t))
const smooth = (t: number) => t * t * (3 - 2 * t)

const vector = (hex: string) => ({ value: new Vector3(...toRgb(hex)) })

/** Draws the jar and its pieces. It holds no game rules. */
export class JarScene {
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(cameraConfig.fov, 1, 0.1, 60)
  private mode: 'scattered' | 'gathering' | 'whole' = 'scattered'
  private theme: Theme
  private container: HTMLElement
  private reduced: boolean
  private uniforms
  private lid: Mesh<BufferGeometry, ShaderMaterial>
  private label: CanvasTexture
  private mist: Mesh
  private bloom: Mesh
  private shadow: Mesh
  private pointer = { x: 0, y: 0 }
  private flowSpeed = 1
  /** Pushes the jar gets from taps in quiet mode. */
  private kick = 0
  private lidHop = 0
  private pose = new Euler()
  private poseMatrix = new Matrix4()
  private lidHome = new Vector3()

  constructor(container: HTMLElement, reduced: boolean, theme: Theme) {
    this.container = container
    this.reduced = reduced
    this.theme = theme
    this.label = createLabelTexture()
    this.uniforms = {
      uTime: { value: 0 },
      uShatter: { value: LONG_SCATTERED },
      uGather: { value: 0 },
      uFlow: { value: 0 },
      uPower: { value: 0.8 },
      uReduced: { value: reduced ? 1 : 0 },
      uScale: { value: 1 },
      uCameraDistance: { value: cameraConfig.distance },
      uView: { value: new Vector2(1, 1) },
      uPose: { value: new Matrix3() },
      uOffset: { value: new Vector3() },
      uPixelRatio: { value: 1 },
      uCrack: { value: 0 },
      uPressure: { value: 0 },
      uSwirl: { value: 0 },
      uPuff: { value: 0 },
      uMistAlpha: { value: 0 },
      uBloom: { value: 0 },
      uShadow: { value: 0 },
      uLidAlpha: { value: 1 },
      uLabel: { value: this.label },
      uLight: vector(theme.light),
      uDeep: vector(theme.deep),
      uLid: vector(theme.lid),
      uMistColor: vector(theme.mist),
      uHot: vector(theme.hot),
    }

    this.renderer = new WebGLRenderer({ antialias: true, alpha: true })
    this.renderer.setClearColor(0, 0)
    container.append(this.renderer.domElement)

    const pieces = createPieces()
    const plane = new PlaneGeometry(2, 2)
    const { pieceVertex, glassFragment } = shaders
    this.shadow = this.mesh(plane, shaders.planeVertex, shaders.shadowFragment, 0)
    const back = this.mesh(pieces.jar, pieceVertex, glassFragment, 1, BackSide, { uBack: { value: 1 } })
    this.mist = this.mesh(createMist(), shaders.mistVertex, shaders.mistFragment, 2)
    this.lid = this.mesh(createLid(), shaders.lidVertex, shaders.lidFragment, 3, DoubleSide)
    this.lid.material.depthWrite = true
    const label = this.mesh(pieces.label, pieceVertex, shaders.labelFragment, 4, DoubleSide)
    label.material.depthWrite = true
    const front = this.mesh(pieces.jar, pieceVertex, glassFragment, 5, FrontSide, { uBack: { value: 0 } })
    const glitter = new Points(
      createGlitter(),
      this.material(shaders.glitterVertex, shaders.glitterFragment, FrontSide),
    )
    glitter.renderOrder = 6
    this.bloom = this.mesh(plane, shaders.planeVertex, shaders.bloomFragment, 7)
    ;(this.bloom.material as ShaderMaterial).depthTest = false
    this.scene.add(this.shadow, back, this.mist, this.lid, label, front, glitter, this.bloom)
    // The shaders move everything, so the original bounds mean nothing.
    this.scene.traverse((object) => {
      object.frustumCulled = false
    })

    this.setLabel('')
    this.resize()
    // Build every shader up front, so pressing start doesn't stutter.
    this.renderer.compile(this.scene, this.camera)
  }

  resize() {
    const width = this.container.clientWidth || 1
    const height = this.container.clientHeight || 1
    const pixelRatio = Math.min(window.devicePixelRatio, 2)
    this.renderer.setPixelRatio(pixelRatio)
    this.renderer.setSize(width, height)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.uniforms.uPixelRatio.value = pixelRatio
    this.uniforms.uView.value.set(halfHeight * this.camera.aspect, halfHeight)
    this.uniforms.uScale.value = jarScale(width, height)
  }

  setPointer(x: number, y: number) {
    this.pointer = { x, y }
  }

  setLabel(words: string) {
    drawLabel(this.label.image as HTMLCanvasElement, words, this.theme)
    this.label.needsUpdate = true
  }

  /** Pulls the pieces back into a jar. Does nothing if it is already whole. */
  gather() {
    if (this.mode !== 'scattered') return
    this.mode = 'gathering'
    this.uniforms.uGather.value = 0.0001
  }

  /** Breaks the jar. Power runs from 0 to 1. */
  shatter(power: number) {
    this.mode = 'scattered'
    this.uniforms.uPower.value = power
    this.uniforms.uShatter.value = 0.0001
    this.uniforms.uGather.value = 0
    this.uniforms.uFlow.value = 0
  }

  /** Knocks the jar, for one tap. */
  nudge() {
    this.kick = Math.min(1.4, this.kick + 0.5)
  }

  render(dt: number, level: number, pressure: number) {
    const u = this.uniforms
    u.uTime.value += this.reduced ? dt * 0.3 : dt
    u.uSwirl.value += dt * (0.25 + level * 2.6) * (this.reduced ? 0.3 : 1)
    this.kick *= Math.exp(-dt * 9)
    this.advance(dt)

    if (this.mode === 'whole') {
      u.uPressure.value = pressure
      u.uCrack.value = pressure < 0.12 ? 0 : smooth((pressure - 0.12) / 0.88)
      u.uBloom.value = pressure ** 2 * 0.28
      u.uMistAlpha.value = Math.min(1, u.uMistAlpha.value + dt * 1.5)
    } else if (this.mode === 'scattered') {
      u.uPressure.value *= Math.exp(-dt * 4)
      u.uBloom.value = (this.reduced ? 0.4 : 0.35 + u.uPower.value * 0.5) * Math.exp(-u.uShatter.value * 2.6)
    } else {
      u.uPressure.value = 0
      u.uCrack.value = 0
      u.uBloom.value = 0
      u.uMistAlpha.value = 0
    }
    u.uPuff.value = this.mode === 'scattered' ? u.uShatter.value : 0
    this.mist.visible = u.uMistAlpha.value > 0 && u.uPuff.value < 1.5
    this.bloom.visible = u.uBloom.value > 0.005 || (this.mode === 'scattered' && u.uShatter.value < 2)

    this.moveJar(dt, level)
    this.moveLid(dt, level)
    this.moveCamera(dt)
    this.renderer.render(this.scene, this.camera)
  }

  /** A copy of the frame just drawn. Only valid straight after render. */
  snapshot(): HTMLCanvasElement {
    const { domElement } = this.renderer
    const copy = document.createElement('canvas')
    const shrink = Math.min(1, 1600 / Math.max(domElement.width, domElement.height))
    copy.width = domElement.width * shrink
    copy.height = domElement.height * shrink
    copy.getContext('2d')!.drawImage(domElement, 0, 0, copy.width, copy.height)
    return copy
  }

  dispose() {
    this.scene.traverse((object) => {
      if (object instanceof Mesh || object instanceof Points) {
        object.geometry.dispose()
        object.material.dispose()
      }
    })
    this.label.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  private advance(dt: number) {
    const u = this.uniforms
    if (this.mode === 'scattered') {
      const since = u.uShatter.value
      // A big blast hangs in the air for a moment.
      const slow = !this.reduced && u.uPower.value > 0.75 && since > 0.12 && since < 0.32
      u.uShatter.value += dt * (slow ? 0.28 : 1)
      this.flowSpeed = lerp(this.flowSpeed, this.reduced ? 0.2 : 1, 1 - Math.exp(-dt * 1.5))
      u.uFlow.value += this.flowSpeed * dt
      u.uShadow.value *= Math.exp(-dt * 5)
    } else if (this.mode === 'gathering') {
      u.uGather.value += dt
      u.uShadow.value = smooth(clamp01((u.uGather.value - 1.4) / 1.4))
      if (u.uGather.value < GATHER_SECONDS) return
      this.mode = 'whole'
      this.flowSpeed = 0
      u.uShatter.value = 0
      u.uGather.value = 0
      u.uFlow.value = 0
    }
  }

  private moveJar(dt: number, level: number) {
    const u = this.uniforms
    const t = u.uTime.value
    const shake = this.reduced || this.mode !== 'whole' ? 0 : level ** 1.4 + this.kick * 0.5
    // Two uneven waves per axis: fast enough to rattle, too uneven to look looped.
    const rattle = (a: number, b: number) => Math.sin(t * a) * 0.6 + Math.sin(t * b) * 0.4
    u.uOffset.value.set(
      rattle(71, 113) * 0.07 * shake,
      -0.12 + Math.abs(rattle(53, 89)) * 0.09 * shake,
      0,
    )
    const sway = this.reduced ? 0 : Math.sin(t * 0.6) * 0.16
    const ease = 1 - Math.exp(-dt * 8)
    this.pose.set(
      0.07 + rattle(61, 97) * 0.035 * shake,
      lerp(this.pose.y, sway + this.pointer.x * 0.2, ease),
      rattle(47, 83) * 0.075 * shake,
    )
    u.uPose.value.setFromMatrix4(this.poseMatrix.makeRotationFromEuler(this.pose))
    this.shadow.position.set(0, u.uOffset.value.y - 1.45 * u.uScale.value, -0.2)
    this.shadow.scale.set(1.75 * u.uScale.value, 0.3 * u.uScale.value, 1)
    this.shadow.visible = u.uShadow.value > 0.01
    this.bloom.position.set(0, -0.1, 1.2)
    this.bloom.scale.setScalar(halfHeight * 1.5)
  }

  private moveLid(dt: number, level: number) {
    const u = this.uniforms
    const t = u.uTime.value
    const scale = u.uScale.value

    const lift = this.reduced || this.mode !== 'whole' ? 0 : level ** 2 * 0.2 + this.kick * 0.09
    this.lidHop = lerp(this.lidHop, lift * (0.45 + 0.55 * Math.abs(Math.sin(t * 24))), 1 - Math.exp(-dt * 40))
    this.lidHome
      .set(0, LID_HEIGHT + this.lidHop, 0)
      .multiplyScalar(scale)
      .applyMatrix3(u.uPose.value)
      .add(u.uOffset.value)

    const view = u.uView.value
    const rest = {
      x: view.x * 0.62 + Math.sin(t * 0.17) * 0.25,
      y: view.y * 0.6 + Math.sin(t * 0.23) * 0.2,
      z: -2.2,
    }

    let away: number
    let alpha = 1
    let near = 0
    if (this.mode === 'whole') {
      away = 0
    } else if (this.reduced) {
      const returning = this.mode === 'gathering'
      const clock = returning ? u.uGather.value / 1.2 : u.uShatter.value / 0.7
      away = clock >= 1 === returning ? 0 : 1
      alpha = clock >= 1 ? Math.min(1, clock - 1) : 1 - clock
    } else {
      const since = u.uShatter.value
      const travel = 1 - Math.exp(-since * lerp(0.9, 1.7, u.uPower.value))
      const pull = smooth(clamp01((u.uGather.value - LID_LANDS + 1.6) / 1.6))
      away = travel * (1 - pull)
      // On a big blast it comes right at the viewer before it floats off.
      if (this.mode === 'scattered' && u.uPower.value > 0.75) near = Math.sin(clamp01(since / 1.3) * Math.PI)
    }

    const { position, rotation } = this.lid
    position.set(
      lerp(this.lidHome.x, rest.x, away),
      lerp(this.lidHome.y, rest.y, away),
      lerp(this.lidHome.z, rest.z, away) + near * 5.6,
    )
    rotation.set(
      lerp(this.pose.x, 1.1 + Math.sin(t * 0.31) * 0.5, away) + near * 1.2,
      lerp(this.pose.y, Math.sin(t * 0.2) * 0.6, away),
      lerp(this.pose.z + this.lidHop * Math.sin(t * 19) * 0.9, 0.5 + Math.sin(t * 0.27) * 0.3, away),
    )
    this.lid.scale.setScalar(scale)
    u.uLidAlpha.value = alpha
  }

  private moveCamera(dt: number) {
    const u = this.uniforms
    const ease = 1 - Math.exp(-dt * 2)
    const reach = this.reduced ? 0 : 0.2
    const { position } = this.camera
    position.x = lerp(position.x, this.pointer.x * reach, ease)
    position.y = lerp(position.y, this.pointer.y * reach, ease)
    position.z = cameraConfig.distance
    this.camera.lookAt(0, 0, 0)
    if (this.reduced || this.mode !== 'scattered') return
    const jolt = u.uPower.value * Math.exp(-u.uShatter.value * 5)
    this.camera.rotation.z += Math.sin(u.uTime.value * 58) * 0.03 * jolt
    this.camera.rotation.x += Math.sin(u.uTime.value * 71) * 0.014 * jolt
  }

  private mesh<T extends BufferGeometry>(
    geometry: T,
    vertexShader: string,
    fragmentShader: string,
    order: number,
    side: Side = FrontSide,
    extra: Record<string, { value: unknown }> = {},
  ) {
    const mesh = new Mesh<BufferGeometry, ShaderMaterial>(
      geometry,
      this.material(vertexShader, fragmentShader, side, extra),
    )
    mesh.renderOrder = order
    return mesh
  }

  private material(
    vertexShader: string,
    fragmentShader: string,
    side: Side,
    extra: Record<string, { value: unknown }> = {},
  ) {
    return new ShaderMaterial({
      uniforms: { ...this.uniforms, ...extra },
      vertexShader,
      fragmentShader,
      side,
      transparent: true,
      depthWrite: false,
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    })
  }
}
