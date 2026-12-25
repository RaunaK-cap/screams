import { PerspectiveCamera, Scene, Vector2, WebGLRenderer } from 'three'
import { camera as cameraConfig, duelSpots, halfHeight, soloSpot } from '../lib/layout'
import type { Theme } from '../lib/themes'
import { Jar, lerp, type SharedUniforms } from './jar'

/** The stage: a camera, your jar, and a stranger's jar when there is one. */
export class JarScene {
  readonly mine: Jar
  /** Built the first time a stranger is wanted, so playing alone stays light. */
  theirs: Jar | null = null
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(cameraConfig.fov, 1, 0.1, 60)
  private container: HTMLElement
  private shared: SharedUniforms
  private pointer = { x: 0, y: 0 }
  private duel = false

  constructor(container: HTMLElement, reduced: boolean, theme: Theme) {
    this.container = container
    this.shared = {
      uTime: { value: 0 },
      uReduced: { value: reduced ? 1 : 0 },
      uCameraDistance: { value: cameraConfig.distance },
      uPixelRatio: { value: 1 },
      uView: { value: new Vector2(1, 1) },
    }
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true })
    this.renderer.setClearColor(0, 0)
    container.append(this.renderer.domElement)

    this.mine = new Jar(this.shared, theme)
    this.scene.add(this.mine.group)
    this.resize()
    // Build every shader up front, so pressing start doesn't stutter.
    this.renderer.compile(this.scene, this.camera)
  }

  /** Gets the stranger's jar ready, out of sight. */
  prepareOpponent(theme: Theme) {
    if (this.theirs) return
    this.theirs = new Jar(this.shared, theme)
    this.scene.add(this.theirs.group)
    this.renderer.compile(this.scene, this.camera)
    this.theirs.hide()
  }

  /** One jar in the middle, or two side by side. */
  setDuel(duel: boolean) {
    this.duel = duel
    this.theirs?.setShown(duel)
    this.placeJars(false)
  }

  resize() {
    const width = this.container.clientWidth || 1
    const height = this.container.clientHeight || 1
    const pixelRatio = Math.min(window.devicePixelRatio, 2)
    this.renderer.setPixelRatio(pixelRatio)
    this.renderer.setSize(width, height)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.shared.uPixelRatio.value = pixelRatio
    this.shared.uView.value.set(halfHeight * this.camera.aspect, halfHeight)
    this.placeJars(true)
  }

  setPointer(x: number, y: number) {
    this.pointer = { x, y }
  }

  render(dt: number) {
    const reduced = this.shared.uReduced.value === 1
    this.shared.uTime.value += reduced ? dt * 0.3 : dt
    this.mine.update(dt, this.pointer.x)
    this.theirs?.update(dt, this.pointer.x)

    const ease = 1 - Math.exp(-dt * 2)
    const reach = reduced ? 0 : 0.2
    const { position, rotation } = this.camera
    position.x = lerp(position.x, this.pointer.x * reach, ease)
    position.y = lerp(position.y, this.pointer.y * reach, ease)
    position.z = cameraConfig.distance
    this.camera.lookAt(0, 0, 0)
    if (!reduced) {
      const jolt = Math.max(this.mine.jolt(), this.theirs?.jolt() ?? 0)
      const t = this.shared.uTime.value
      rotation.z += Math.sin(t * 58) * 0.03 * jolt
      rotation.x += Math.sin(t * 71) * 0.014 * jolt
    }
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
    this.mine.dispose()
    this.theirs?.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  private placeJars(jump: boolean) {
    const { clientWidth, clientHeight } = this.container
    const [left, right] = duelSpots(clientWidth || 1, clientHeight || 1)
    this.mine.moveTo(this.duel ? left : soloSpot(clientWidth || 1, clientHeight || 1), jump)
    this.theirs?.moveTo(right, true)
  }
}
