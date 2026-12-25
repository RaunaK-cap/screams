export type Rgb = [red: number, green: number, blue: number]

/** A jam flavour. The page is the backdrop, the lid colour is the accent. */
export type Theme = {
  name: string
  /** Backdrop, from the lit middle to the edges. */
  light: string
  jam: string
  deep: string
  /** The scream lettering behind the jar. */
  shout: string
  /** Jar lid and buttons. */
  lid: string
  /** The mist in the jar, calm and then at full pressure. */
  mist: string
  hot: string
}

export const THEMES: Theme[] = [
  {
    name: 'raspberry',
    light: '#d2214f',
    jam: '#a90f40',
    deep: '#6d0730',
    shout: '#ff5f86',
    lid: '#ffd9a0',
    mist: '#ff7aa0',
    hot: '#fff0c9',
  },
  {
    name: 'marmalade',
    light: '#e2660f',
    jam: '#bd4606',
    deep: '#7c2703',
    shout: '#ff9c3d',
    lid: '#fff1d2',
    mist: '#ffb84d',
    hot: '#fffbe0',
  },
  {
    name: 'pickle',
    light: '#1d8453',
    jam: '#0f6240',
    deep: '#073a2a',
    shout: '#3fbd78',
    lid: '#ffe05c',
    mist: '#9be86b',
    hot: '#fdffd0',
  },
  {
    name: 'blueberry',
    light: '#3355de',
    jam: '#2039b3',
    deep: '#111f6c',
    shout: '#6c8dff',
    lid: '#ff9db8',
    mist: '#8fb4ff',
    hot: '#ffe9f4',
  },
  {
    name: 'grape',
    light: '#7a35c9',
    jam: '#5a1fa3',
    deep: '#330d66',
    shout: '#a96bff',
    lid: '#c8f26d',
    mist: '#d58bff',
    hot: '#f6ffd6',
  },
]

export function toRgb(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16)
  return [(value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255]
}

/** Any theme except the previous one, so a refresh always looks different. */
export function pickTheme(previous: string | null, random = Math.random): Theme {
  const options = THEMES.filter((theme) => theme.name !== previous)
  return options[Math.floor(random() * options.length)]
}

const KEY = 'scream-jar:theme'

/** Picks the theme for this page load and remembers it for the next one. */
export function themeForVisit(): Theme {
  try {
    const theme = pickTheme(localStorage.getItem(KEY))
    localStorage.setItem(KEY, theme.name)
    return theme
  } catch {
    return pickTheme(null)
  }
}

/** Blends two colours. An amount of 1 is all `into`. */
function mix(hex: string, into: string, amount: number): string {
  const target = toRgb(into)
  const channels = toRgb(hex).map((from, i) => Math.round((from + (target[i] - from) * amount) * 255))
  return `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`
}

const NIGHT = '#050407'

/** The same flavour with the lights off. The jar and lid keep their colours. */
export function darken(theme: Theme): Theme {
  const jam = mix(theme.jam, NIGHT, 0.84)
  return {
    ...theme,
    light: mix(theme.light, NIGHT, 0.68),
    jam,
    deep: mix(theme.deep, NIGHT, 0.88),
    shout: mix(theme.shout, jam, 0.3),
  }
}

const DARK_KEY = 'scream-jar:dark'

export function loadDark(): boolean {
  try {
    return localStorage.getItem(DARK_KEY) === 'yes'
  } catch {
    return false
  }
}

export function saveDark(dark: boolean) {
  try {
    localStorage.setItem(DARK_KEY, dark ? 'yes' : 'no')
  } catch {
    // Private windows can refuse. The choice then lasts until a refresh.
  }
}

export function applyTheme(theme: Theme) {
  const { style } = document.documentElement
  for (const key of ['light', 'jam', 'deep', 'shout', 'lid'] as const) {
    style.setProperty(`--color-${key}`, theme[key])
  }
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.jam)
}
