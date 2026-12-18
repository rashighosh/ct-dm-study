import { TalkingHead } from './talkinghead-files/talkinghead.mjs'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Group } from 'three'

// ============================================================
// Config
// ============================================================

// const BASE_URL = 'http://127.0.0.1:8000'
// const BASE_URL =
//   'https://7bnfepvywhuc3ip5onitak3se40hivzn.lambda-url.us-east-1.on.aws'
const BASE_URL = 'https://d37uw0affmx3e1.cloudfront.net'

// ============================================================
// Helper function for SHA-256 for POST requests
// ============================================================
async function sha256Hex(text) {
  const hash = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text),
  )
  return [...new Uint8Array(hash)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

let activeCompanionId = null

const COMPANION_CHARACTERS = {
  jordan1: {
    url: '/character-models/companion-characters/f1.glb',
    body: 'F',
  },
  jordan2: {
    url: '/character-models/companion-characters/f2.glb',
    body: 'F',
  },
  jordan3: {
    url: '/character-models/companion-characters/m1.glb',
    body: 'M',
  },
  jordan4: {
    url: '/character-models/companion-characters/m2.glb',
    body: 'M',
  },
}

// ============================================================
// Module state
// ============================================================

let head = null // Dr. Alex (doctor) TalkingHead instance
let head1 = null // Jordan (companion) TalkingHead instance
let alexChair = null
let alexSwivelGroup = null
let jordanChair = null
let jordanSwivelGroup = null

let onSubtitleCallback = null
let subtitleRunId = 0

let isSwiping = false // kill switch for the swipe gesture loop
let isWriting = false // kill switch for the swipe gesture loop

// Resume suspended audio contexts on first user interaction (autoplay policy)
document.addEventListener(
  'click',
  () => {
    if (head?.audioCtx?.state === 'suspended') {
      head.audioCtx.resume()
    }
    if (head1?.audioCtx?.state === 'suspended') {
      head1.audioCtx.resume()
    }
  },
  { once: true },
)

const gltfLoader = new GLTFLoader()

function getDoctorHead() {
  return head
}

function addChairBehindAvatar(
  head,
  url = '/assets/office_chair_green_reference.glb',
) {
  gltfLoader.load(url, (gltf) => {
    const chair = gltf.scene
    chair.position.set(0, -0.05, -0.35) // push further back, no rotation needed
    head.scene.add(chair)

    if (head === getDoctorHead()) {
      alexChair = chair

      // Create a shared rotation pivot for Alex and the chair.
      alexSwivelGroup = new Group()
      head.scene.add(alexSwivelGroup)

      // Preserve both objects' current world positions.
      alexSwivelGroup.attach(head.armature)
      alexSwivelGroup.attach(chair)
    }

    if (head === head1) {
      jordanChair = chair

      // Create a shared rotation pivot for Jordan and the chair.
      jordanSwivelGroup = new Group()
      head.scene.add(jordanSwivelGroup)

      jordanSwivelGroup.attach(head.armature)
      jordanSwivelGroup.attach(chair)
    }
  })
}

// ============================================================
// Character initialization / lifecycle
// ============================================================

export async function initDoctorCharacter(containerNode, view = 'mid') {
  head = new TalkingHead(containerNode, {
    lipsyncModules: ['en'],
    cameraView: view, // full, mid, upper, head,
    cameraY: 0.37,
    cameraDistance: -1,
    cameraRotateEnable: false,
    cameraPanEnable: false,
    cameraZoomEnable: false,
    avatarIdleEyeContact: 1,
    avatarIdleHeadMove: 1,
    avatarSpeakingEyeContact: 1,
    avatarSpeakingHeadMove: 1,
  })

  await head.showAvatar({
    url: '/character-models/test.glb',
    body: 'M',
    avatarMood: 'neutral',
    ttsLang: 'en-GB',
    ttsVoice: 'en-GB-Standard-A',
    lipsyncLang: 'en',
  })
  addChairBehindAvatar(head, '/assets/office_chair_green_reference.glb')
  head.playPose('chair')

  return head
}

export async function initCompanionCharacter(containerNode, selectedCompanion) {
  activeCompanionId = Object.hasOwn(COMPANION_CHARACTERS, selectedCompanion)
    ? selectedCompanion
    : 'jordan1'

  const companion = COMPANION_CHARACTERS[activeCompanionId]
  console.log(activeCompanionId)
  head1 = new TalkingHead(containerNode, {
    lipsyncModules: ['en'],
    cameraView: 'mid', // full, mid, upper, head,
    cameraY: ['jordan3', 'jordan4'].includes(activeCompanionId) ? 0.37 : 0.31,
    cameraDistance: -1,
    avatarIdleEyeContact: 1,
    avatarIdleHeadMove: 1,
    avatarSpeakingEyeContact: 1,
    avatarSpeakingHeadMove: 1,
    cameraRotateEnable: false,
    cameraPanEnable: false,
    cameraZoomEnable: false,
  })

  await head1.showAvatar({
    url: companion.url,
    body: companion.body,
    avatarMood: 'neutral',
    ttsLang: 'en-GB',
    ttsVoice: 'en-GB-Standard-A',
    lipsyncLang: 'en',
  })
  addChairBehindAvatar(head1, '/assets/office_chair_green_reference.glb')
  head1.playPose(
    ['jordan1', 'jordan2'].includes(activeCompanionId)
      ? 'chair2_female'
      : 'chair2',
  )

  return head1
}

export function stopCharacter() {
  head?.stop()
}

async function disposeTalkingHead(instance) {
  if (!instance) return

  // Stop current speech, gestures, and animation activity.
  try {
    instance.stop?.()
  } catch (error) {
    console.warn('Could not stop TalkingHead:', error)
  }

  try {
    instance.stopGesture?.(0)
  } catch (error) {
    console.warn('Could not stop TalkingHead gesture:', error)
  }

  // Prefer the library's own cleanup method when available.
  if (typeof instance.dispose === 'function') {
    try {
      await instance.dispose()
      return
    } catch (error) {
      console.warn('TalkingHead dispose failed; using fallback cleanup:', error)
    }
  }

  // Fallback cleanup for the underlying Three.js renderer.
  try {
    instance.renderer?.setAnimationLoop?.(null)
    instance.renderer?.dispose?.()
    instance.renderer?.forceContextLoss?.()
  } catch (error) {
    console.warn('Could not dispose TalkingHead renderer:', error)
  }

  try {
    instance.controls?.dispose?.()
  } catch (error) {
    console.warn('Could not dispose TalkingHead controls:', error)
  }

  // Remove the old WebGL canvas.
  try {
    instance.renderer?.domElement?.remove()
  } catch (error) {
    console.warn('Could not remove TalkingHead canvas:', error)
  }

  // Release its audio context.
  try {
    if (instance.audioCtx && instance.audioCtx.state !== 'closed') {
      await instance.audioCtx.close()
    }
  } catch (error) {
    console.warn('Could not close TalkingHead audio context:', error)
  }
}

export async function disposeCharacters() {
  // Stop any persistent loops or stale subtitle callbacks.
  isSwiping = false
  subtitleRunId += 1
  onSubtitleCallback = null

  const doctor = head
  const companion = head1

  // Clear the shared references immediately so no new calls use old instances.
  head = null
  head1 = null

  await Promise.allSettled([
    disposeTalkingHead(doctor),
    disposeTalkingHead(companion),
  ])
}

// ============================================================
// Gestures (TalkingHead built-in gesture system)
// Mostly act on head1 (Jordan/companion); a couple act on head
// (Dr. Alex/doctor) - kept explicit per-function rather than
// parameterized, so the target character stays obvious at a glance.
// ============================================================

export async function shrug() {
  head1?.stopGesture(3000)
  head1?.playGesture('shrug')
}

export async function thinking() {
  head1?.stopGesture(1500)
  head1?.playGesture('think', Infinity, false, 1500)
}

export async function thinkingTurn() {
  head1?.stopGesture(1500)
  head1?.playGesture('thinkTurn', Infinity, false, 3000)
}

export async function thinkingDoctor() {
  head?.stopGesture(1500)
  head?.playGesture('think', Infinity, false, 1500)
}

export async function thumbsup() {
  head1?.stopGesture(3000)
  head1?.playGesture('thumbup', Infinity, false, 1500)
}

export async function thumbsupQuick() {
  head1.playGesture('thumbup', 2, false, 1000)
}

export async function thumbsupDoctorQuick() {
  head?.playGesture('thumbup', 2, false, 1000)
}

export async function wave() {
  head1?.stopGesture(0)
  head1?.playGesture('handup', 3, false, 500)
}

export async function waveDoctor() {
  head?.stopGesture(0)
  head?.playGesture('handup', 3, false, 500)
}

export async function ready() {
  head1?.stopGesture(3000)
  head1?.playGesture('ok')
}

export async function lookup() {
  head1?.stopGesture(3000)
  head1?.playGesture('lookup')
}

export async function lookdown() {
  head1?.stopGesture(1500)
  head1?.playGesture('lookdown', Infinity, false, 1500)
}

export async function lookright() {
  head1?.stopGesture(1500)
  head1?.playGesture('lookright', Infinity, true, 1500)
}

export async function alexLookAtJordan() {
  head?.stopGesture(1500)
  head?.playGesture('lookright', Infinity, true, 1500)
}

let alexSwivelAnimation = null

export function swivelAlexTowardJordan(turn = true) {
  if (!alexSwivelGroup) return

  // Cancel any unfinished swivel animation.
  if (alexSwivelAnimation) {
    cancelAnimationFrame(alexSwivelAnimation)
  }

  const start = alexSwivelGroup.rotation.y
  const target = turn ? Math.PI / 25 : 0
  const duration = 700
  const startTime = performance.now()

  function animate(now) {
    const progress = Math.min((now - startTime) / duration, 1)
    const eased = 0.5 - Math.cos(progress * Math.PI) / 2

    alexSwivelGroup.rotation.y = start + (target - start) * eased

    if (progress < 1) {
      alexSwivelAnimation = requestAnimationFrame(animate)
    } else {
      alexSwivelAnimation = null
    }
  }

  alexSwivelAnimation = requestAnimationFrame(animate)
}

let jordanSwivelAnimation = null

export function swivelJordanTowardAlex(turn = true) {
  if (!jordanSwivelGroup) return

  // Cancel any unfinished swivel animation.
  if (jordanSwivelAnimation) {
    cancelAnimationFrame(jordanSwivelAnimation)
  }

  const start = jordanSwivelGroup.rotation.y
  const target = turn ? -Math.PI / 25 : 0
  const duration = 700
  const startTime = performance.now()

  function animate(now) {
    const progress = Math.min((now - startTime) / duration, 1)
    const eased = 0.5 - Math.cos(progress * Math.PI) / 2

    jordanSwivelGroup.rotation.y = start + (target - start) * eased

    if (progress < 1) {
      jordanSwivelAnimation = requestAnimationFrame(animate)
    } else {
      jordanSwivelAnimation = null
    }
  }

  jordanSwivelAnimation = requestAnimationFrame(animate)
}

export async function jordanLookAtAlex() {
  head1?.stopGesture(1500)
  head1?.playGesture('lookright', Infinity, false, 1500)
}

export async function indexFingerRaise() {
  head1?.stopGesture(1500)
  head1?.playGesture('indexFingerRaise', Infinity, false, 1500)
}

export async function rightGesture() {
  head1?.playGesture('rightGesture')
}

export async function sourcesGesture() {
  head?.playGesture('sourcesGesture')
}

export async function leftGesture() {
  head1?.playGesture('leftGesture', Infinity, true, 1500)
}

export async function introduceCharacter() {
  head1?.playGesture('introduceCharacter')
}

export async function headNod() {
  head.playGesture('yes', 5, false, 1500)
  // head.playAnimation('/animations/Looking Around.fbx')
}

export async function stopAlexGesture() {
  head?.stopGesture(3000)
}

export async function stopCompanionGesture() {
  head1?.stopGesture(3000)
}

// --- Swipe gesture loop (stateful start/stop pair) ---

async function playSmoothSequence(talkingHead, sequence) {
  for (const item of sequence) {
    talkingHead.playGesture(item.name, item.dur, item.mirror, item.ms)

    // Overlap by 20ms to keep the engine's "exponential smoothing" active
    const overlap = 20
    const waitTime = item.dur * 1000 - overlap

    await new Promise((resolve) => setTimeout(resolve, Math.max(0, waitTime)))
  }
}

export async function startSwiping() {
  if (isSwiping) return // prevent multiple loops starting at once
  isSwiping = true

  // Initial lift (only happens once at the start)
  await playSmoothSequence(head, [{ name: 'swipeReady', dur: 1, ms: 1000 }])

  const loopMoves = [
    { name: 'swipeDone', dur: 0.9, ms: 2000 },
    { name: 'swipeReady', dur: 0.9, ms: 2000 },
  ]

  while (isSwiping) {
    await playSmoothSequence(head, loopMoves)
  }

  // Final drop (only happens once when isSwiping becomes false)
  await playSmoothSequence(head, [{ name: null, dur: 0, ms: 200 }])
}

export function stopSwiping() {
  isSwiping = false
}

export async function startWriting() {
  if (isWriting) return
  isWriting = true

  await playSmoothSequence(head1, [{ name: 'boardTurn', dur: 2.05, ms: 1800 }])
  await playSmoothSequence(head1, [{ name: 'boardReady', dur: 0.5, ms: 800 }])

  const strokeMoves = [
    { name: 'writeStrokeA', dur: 0.3, ms: 650 },
    { name: 'writeStrokeB', dur: 0.3, ms: 650 },
  ]

  let strokeCount = 0
  while (isWriting) {
    await playSmoothSequence(head1, strokeMoves)
    strokeCount++
    if (isWriting && strokeCount % 6 === 0) {
      await playSmoothSequence(head1, [
        { name: 'writeShift', dur: 0.7, ms: 700 },
      ])
    }
  }
  // No turn-back here anymore — stopWriting owns that now
}

export async function stopWriting() {
  if (!isWriting) return
  isWriting = false

  await playSmoothSequence(head1, [{ name: 'armDown', dur: 0.5, ms: 800 }])
  await playSmoothSequence(head1, [
    { name: 'boardTurnBack', dur: 2.01, ms: 1200 },
  ])
  await playSmoothSequence(head1, [{ name: null, dur: 0, ms: 200 }])
}

// Registry mapping gesture names (strings) to their trigger functions,
// used by playGesture() below to invoke a gesture dynamically by name.
export const gestures = {
  shrug,
  thumbsup,
  thumbsupQuick,
  thumbsupDoctorQuick,
  thinking,
  thinkingDoctor,
  thinkingTurn,
  ready,
  lookup,
  lookdown,
  lookright,
  alexLookAtJordan,
  jordanLookAtAlex,
  indexFingerRaise,
  headNod,
  startSwiping,
  stopSwiping,
  wave,
  waveDoctor,
  rightGesture,
  stopCompanionGesture,
  stopAlexGesture,
  sourcesGesture,
  startWriting,
  stopWriting,
}

export function playGesture(name) {
  const gesture = gestures[name]

  if (!gesture) {
    console.warn(`Unknown gesture: "${name}"`)
    return
  }

  gesture()
}

// ============================================================
// Subtitles
// ============================================================

export function setSubtitleCallback(fn) {
  onSubtitleCallback = fn
}

function isMonotonic(timestamps) {
  for (let i = 1; i < timestamps.length; i++) {
    if (timestamps[i].start < timestamps[i - 1].start) return false
  }
  return true
}

function createSubtitleTimers({
  timestamps,
  runId,
  onSubtitle,
  wordsPerCaption = 8,
}) {
  if (!onSubtitle || timestamps.length === 0) {
    return []
  }

  const timers = []

  for (let index = 0; index < timestamps.length; index += wordsPerCaption) {
    const timer = setTimeout(() => {
      if (runId !== subtitleRunId) return

      const caption = timestamps
        .slice(index, index + wordsPerCaption)
        .map((item) => item.word.trim())
        .join(' ')

      onSubtitle(caption)
    }, timestamps[index].start * 1000)

    timers.push(timer)
  }

  return timers
}

// ============================================================
// Preparing & queuing speech
// ============================================================

export async function prepareSpeech(text, character = 'doctor') {
  const activeHead = character === 'companion' ? head1 : head
  const body = JSON.stringify({
    text,
    character,
    companion: character === 'companion' ? activeCompanionId : null,
  })

  const ttsRes = await fetch(`${BASE_URL}/tts`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-amz-content-sha256': await sha256Hex(body),
    },
    body: body,
  })

  if (!ttsRes.ok) {
    throw new Error(`TTS request failed (${ttsRes.status})`)
  }

  const { audio, timestamps: rawTimestamps = [] } = await ttsRes.json()

  const timestamps = isMonotonic(rawTimestamps) ? rawTimestamps : []

  const audioBytes = Uint8Array.from(atob(audio), (character) =>
    character.charCodeAt(0),
  )

  const audioBuffer = await activeHead.audioCtx.decodeAudioData(
    audioBytes.buffer,
  )

  return {
    activeHead,
    text,
    timestamps,
    audioBuffer,
  }
}

export async function playPreparedSpeech({
  prepared,
  gesture = null,
  onStart = null,
  onSubtitle = null,
  gestureRole = null,
}) {
  const { activeHead, text, timestamps, audioBuffer } = prepared

  const words = timestamps.map((item) =>
    item.word.trim().replace(/[.,!?;:]/g, ''),
  )

  const wtimes = timestamps.map((item) => item.start * 1000)

  const wdurations = timestamps.map((item) => (item.end - item.start) * 1000)

  activeHead.stopGesture()

  if (gesture) {
    activeHead.playGesture(gesture, 1)
  }

  const runId = ++subtitleRunId
  const subtitleTimers = []

  if (onSubtitle) {
    if (timestamps.length > 0) {
      const wordsPerCaption = 8

      for (let index = 0; index < timestamps.length; index += wordsPerCaption) {
        const timer = window.setTimeout(() => {
          if (runId !== subtitleRunId) return

          const caption = timestamps
            .slice(index, index + wordsPerCaption)
            .map((item) => item.word)
            .join(' ')

          onSubtitle(caption)
        }, timestamps[index].start * 1000)

        subtitleTimers.push(timer)
      }
    } else {
      onSubtitle(text)
    }
  }

  const { markers, mtimes } = createSpeechGestures(
    activeHead,
    audioBuffer,
    gestureRole,
  )

  onStart?.()

  activeHead.speakAudio(
    {
      audio: audioBuffer,
      words,
      wtimes,
      wdurations,
      markers,
      mtimes,
    },
    { isRaw: true },
    null,
  )

  return new Promise((resolve) => {
    window.setTimeout(() => {
      subtitleTimers.forEach(window.clearTimeout)

      if (runId === subtitleRunId) {
        onSubtitle?.('')
      }

      resolve()
    }, audioBuffer.duration * 1000)
  })
}

// ============================================================
// Speech / lipsync - dynamic TTS (calls backend /tts endpoint)
// ============================================================

export function speakText(text) {
  head?.speakText(text)
}

const ROLE_GESTURE_PROFILES = {
  doctor: {
    gesturePool: ['rightGesture', 'leftGesture'],
    gestureInterval: 4500,
    minGestureSpacing: 2500,
    gestureHold: 1200,
  },

  companion: {
    gesturePool: ['talkopen', 'talkopen', 'rightGesture', 'leftGesture'],
    gestureInterval: 2500,
    minGestureSpacing: 1800,
    gestureHold: 1200,
  },
}

function createSpeechGestures(activeHead, audioBuffer, role = null) {
  const markers = []
  const mtimes = []

  const profile = ROLE_GESTURE_PROFILES[role] || {
    gesturePool: ['talkopen', 'rightGesture'],
    gestureInterval: 3500,
    minGestureSpacing: 2000,
    gestureHold: 1200,
  }

  const { gesturePool, gestureInterval, minGestureSpacing, gestureHold } =
    profile
  const durationMs = audioBuffer.duration * 1000

  if (durationMs <= 2500) {
    return { markers, mtimes }
  }

  const numberOfGestures = Math.max(1, Math.floor(durationMs / gestureInterval))

  const usedTimes = []

  for (let i = 0; i < numberOfGestures; i++) {
    const minTime = 1200
    const maxTime = durationMs - 1200

    if (maxTime <= minTime) break

    const time = minTime + Math.random() * (maxTime - minTime)

    const tooClose = usedTimes.some(
      (used) => Math.abs(used - time) < minGestureSpacing,
    )
    if (tooClose) continue

    usedTimes.push(time)

    const gesture = gesturePool[Math.floor(Math.random() * gesturePool.length)]

    markers.push(() => {
      activeHead.playGesture(gesture, 1.6, false, gestureHold)
    })

    mtimes.push(time)
  }

  return { markers, mtimes }
}

export async function speakWithLipsync(
  text,
  character = 'doctor',
  gesture = null,
  onStart = null,
  onSubtitle = null,
) {
  const activeHead = character === 'companion' ? head1 : head

  const body = JSON.stringify({
    text,
    character,
    companion: character === 'companion' ? activeCompanionId : null,
  })

  const ttsRes = await fetch(`${BASE_URL}/tts`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-amz-content-sha256': await sha256Hex(body),
    },
    body: body,
  })

  const { audio, timestamps: rawTimestamps = [] } = await ttsRes.json()

  const timestamps = isMonotonic(rawTimestamps) ? rawTimestamps : []

  if (!isMonotonic(rawTimestamps)) {
    console.warn(
      'Non-monotonic timestamps from /tts; falling back to plain caption.',
    )
  }

  const audioBytes = Uint8Array.from(atob(audio), (c) => c.charCodeAt(0))
  const audioBuffer = await activeHead.audioCtx.decodeAudioData(
    audioBytes.buffer,
  )

  const words = timestamps.map((t) => t.word.trim().replace(/[.,!?;:]/g, ''))
  const wtimes = timestamps.map((t) => t.start * 1000)
  const wdurations = timestamps.map((t) => (t.end - t.start) * 1000)

  activeHead.stopGesture()

  if (gesture) {
    activeHead.playGesture(gesture, 1)
  }

  onStart?.()
  onSubtitle?.('')

  const runId = ++subtitleRunId
  const subtitleTimers = []

  if (onSubtitle) {
    if (timestamps.length > 0) {
      const WORDS_PER_CAPTION = 8

      for (let i = 0; i < timestamps.length; i += WORDS_PER_CAPTION) {
        const timer = setTimeout(() => {
          if (runId !== subtitleRunId) return
          const caption = timestamps
            .slice(i, Math.min(i + WORDS_PER_CAPTION, timestamps.length))
            .map((item) => item.word)
            .join(' ')

          onSubtitle(caption)
        }, timestamps[i].start * 1000)

        subtitleTimers.push(timer)
      }
    } else {
      onSubtitle(text)
    }
  }

  const { markers, mtimes } = createSpeechGestures(activeHead, audioBuffer)

  activeHead.speakAudio(
    {
      audio: audioBuffer,
      words,
      wtimes,
      wdurations,
      markers,
      mtimes,
    },
    { isRaw: true },
    null,
  )

  return new Promise((resolve) => {
    setTimeout(() => {
      subtitleTimers.forEach(clearTimeout)
      if (runId === subtitleRunId) {
        onSubtitle?.('')
      }

      resolve()
    }, audioBuffer.duration * 1000)
  })
}

// ============================================================
// Speech / lipsync - static/pre-rendered audio
// Intro gestures are defined here and synchronized to timestamps
// ============================================================

const STATIC_GESTURE_MAPS = {
  // Dr. Alex — Multiple Distributed introduction
  '/intro-voices/doctor-audio-ALEX_INTRO_1_SINGLE_1.mp3': [
    {
      at: 0,
      target: 'doctor',
      gesture: 'handup',
      dur: 1,
      transition: 500,
      reset: true,
    },
    {
      at: 2.5,
      target: 'doctor',
      gesture: 'chest',
      dur: 2,
      transition: 500,
      reset: true,
    },
    {
      at: 5,
      target: 'doctor',
      gesture: 'talkopen',
      dur: 1.5,
      transition: 500,
      reset: true,
    },
    {
      at: 7.5,
      target: 'doctor',
      gesture: 'rightGesture',
      dur: 3,
      transition: 500,
      reset: true,
    },
  ],
  '/intro-voices/doctor-audio-ALEX_INTRO_1_MULTIPLE_1.mp3': [
    {
      at: 0,
      target: 'doctor',
      gesture: 'handup',
      dur: 1,
      transition: 500,
      reset: true,
    },
    {
      at: 1.5,
      target: 'doctor',
      gesture: 'introduceJordan',
      dur: 1,
      transition: 500,
      reset: true,
    },
    {
      at: 1.7,
      target: 'companion',
      gesture: 'handup',
      dur: 1,
      transition: 500,
      reset: true,
      resetTransition: 600,
    },
    {
      at: 2.5,
      target: 'doctor',
      gesture: 'chest',
      dur: 2,
      transition: 500,
      reset: true,
    },
    {
      at: 5,
      target: 'doctor',
      gesture: 'talkopen',
      dur: 1.5,
      transition: 500,
      reset: true,
    },
    {
      at: 7.5,
      target: 'doctor',
      gesture: 'rightGesture',
      dur: 3,
      transition: 500,
      reset: true,
    },
  ],

  '/intro-voices/doctor-audio-ALEX_INTRO_1_MULTIPLE_2.mp3': [
    {
      at: 2.5,
      target: 'doctor',
      gesture: 'leftGesture',
      dur: 3,
      transition: 500,
      reset: true,
    },
    {
      at: 6,
      target: 'doctor',
      gesture: 'talkopen',
      dur: 3,
      transition: 500,
      reset: true,
    },
  ],

  '/intro-voices/doctor-audio-ALEX_INTRO_1_MULTIPLE_3.mp3': [
    {
      at: 0,
      target: 'doctor',
      gesture: 'chest',
      dur: 1.5,
      transition: 500,
      reset: true,
    },
    {
      at: 2,
      target: 'doctor',
      gesture: 'talkopen',
      dur: 1.5,
      transition: 500,
      reset: true,
    },
    {
      at: 4,
      target: 'doctor',
      gesture: 'leftGesture',
      dur: 1.5,
      transition: 500,
      reset: true,
    },
    {
      at: 7.5,
      target: 'doctor',
      gesture: 'talkopen',
      dur: 1.5,
      transition: 500,
      reset: true,
    },
    {
      at: 10.5,
      target: 'doctor',
      gesture: 'talkopen',
      dur: 3,
      transition: 500,
      reset: true,
    },
    {
      at: 18.5,
      target: 'doctor',
      gesture: 'talkopen',
      dur: 3,
      transition: 500,
      reset: true,
    },
  ],

  // Jordan — Multiple Distributed introduction

  '/intro-voices/companion-audio-JORDAN_INTRO_1_MULTIPLE_1.mp3': [
    {
      at: 0,
      target: 'companion',
      gesture: 'lookLeft',
      dur: 1.5,
      transition: 500,
      reset: true,
    },
    {
      at: 2,
      target: 'companion',
      gesture: 'rightGesture',
      dur: 1.5,
      transition: 500,
      reset: true,
    },
    {
      at: 5,
      target: 'companion',
      gesture: 'talkopen',
      dur: 3,
      transition: 500,
      reset: true,
    },
    {
      at: 10.5,
      target: 'companion',
      gesture: 'rightGesture',
      dur: 3,
      transition: 500,
      reset: true,
    },
  ],

  '/intro-voices/companion-audio-JORDAN_INTRO_1_MULTIPLE_2.mp3': [
    {
      at: 0,
      target: 'companion',
      gesture: 'chest',
      dur: 1.5,
      transition: 500,
      reset: true,
    },
    {
      at: 2,
      target: 'companion',
      gesture: 'rightGesture',
      dur: 1.5,
      transition: 500,
      reset: true,
    },
    {
      at: 5.5,
      target: 'companion',
      gesture: 'talkopen',
      dur: 1.5,
      transition: 500,
      reset: true,
    },
    {
      at: 8.5,
      target: 'companion',
      gesture: 'leftGesture',
      dur: 2.5,
      transition: 500,
      reset: true,
    },
    {
      at: 11,
      target: 'companion',
      gesture: 'talkopen',
      dur: 1.5,
      transition: 500,
      reset: true,
    },
    {
      at: 13,
      target: 'companion',
      gesture: 'rightGesture',
      dur: 2,
      transition: 500,
      reset: true,
    },
  ],

  '/intro-voices/companion-audio-JORDAN_INTRO_1_MULTIPLE_3.mp3': [
    {
      at: 0,
      target: 'companion',
      gesture: 'talkopen',
      dur: 1,
      transition: 500,
      reset: true,
    },
    {
      at: 3,
      target: 'companion',
      gesture: 'rightGesture',
      dur: 1,
      transition: 500,
      reset: true,
    },
  ],

  '/intro-voices/companion-audio-JORDAN_INTRO_1_MULTIPLE_4.mp3': [
    {
      at: 0,
      target: 'companion',
      gesture: 'talkopen',
      dur: 1.5,
      transition: 500,
      reset: true,
    },
    {
      at: 3,
      target: 'companion',
      gesture: 'rightGesture',
      dur: 1.5,
      transition: 500,
      reset: true,
    },
  ],

  '/intro-voices/companion-audio-JORDAN_INTRO_1_MULTIPLE_5.mp3': [],
}

// Reuse Jordan's supportive intro gestures for Alex in Condition 2.
for (let i = 1; i <= 5; i++) {
  const jordanPath = `/intro-voices/companion-audio-JORDAN_INTRO_1_MULTIPLE_${i}.mp3`

  const alexPath = `/intro-voices/doctor-audio-ALEX_INTRO_1_COMBINED_${i}.mp3`

  STATIC_GESTURE_MAPS[alexPath] = STATIC_GESTURE_MAPS[jordanPath]
    .filter((cue) => cue.gesture !== 'lookLeft')
    .map((cue) => ({
      ...cue,
      target: 'doctor',
    }))
}

function normalizeWord(word) {
  return word
    .trim()
    .toLowerCase()
    .replace(/[.,!?;:]/g, '')
}

function buildGestureMarkers({
  audioPath,
  timestamps,
  wtimes,
  activeHead,
  character,
  gesturesEnabled,
}) {
  if (!gesturesEnabled) {
    return { markers: [], mtimes: [] }
  }

  const gestureAudioPath = audioPath.replace(
    /companion-(female|male)-audio-/,
    'companion-audio-',
  )

  const gestureDefinitions = STATIC_GESTURE_MAPS[gestureAudioPath] || []

  const normalizedTimestampWords = timestamps.map((item) =>
    normalizeWord(item.word),
  )

  const markers = []
  const mtimes = []

  gestureDefinitions.forEach(
    ({
      at,
      word,
      target = character,
      gesture,
      dur = 2,
      transition = 800,
      resetTransition = 600,
      mirror = false,
      occurrence = 0,
      reset = true,
    }) => {
      let startTime

      // Option 1: Trigger at a specific time (in seconds)
      if (typeof at === 'number') {
        startTime = at * 1000
      }

      // Option 2: Trigger when a specific word is spoken
      else if (word) {
        const targetWord = normalizeWord(word)

        const matchingIndexes = normalizedTimestampWords
          .map((timestampWord, index) =>
            timestampWord === targetWord ? index : -1,
          )
          .filter((index) => index !== -1)

        const index = matchingIndexes[occurrence]

        if (index === undefined) {
          console.warn(
            `Gesture word "${word}" not found in timestamps for ${audioPath}`,
          )
          return
        }

        startTime = wtimes[index]
      } else {
        console.warn(`Gesture needs either "at" or "word" for ${audioPath}`)
        return
      }

      // Choose which character performs the gesture
      const gestureHead = target === 'companion' ? head1 : head

      // Start gesture
      markers.push(() => {
        gestureHead?.playGesture(gesture, dur, mirror, transition)
      })

      mtimes.push(startTime)

      // Return to resting pose
      if (reset) {
        markers.push(() => {
          gestureHead?.stopGesture(resetTransition)
        })

        mtimes.push(startTime + dur * 1000)
      }
    },
  )

  // Sort markers chronologically
  const scheduledMarkers = markers
    .map((marker, index) => ({
      marker,
      time: mtimes[index],
    }))
    .sort((a, b) => a.time - b.time)

  return {
    markers: scheduledMarkers.map((item) => item.marker),
    mtimes: scheduledMarkers.map((item) => item.time),
  }
}

export async function speakWithLipsyncStatic(
  audioPath,
  timestampsPath,
  character = 'doctor',
  gestures = true,
  onSubtitle = null,
  onPlaybackStart = null,
) {
  const activeHead = character === 'companion' ? head1 : head

  const [audioRes, timestampsRes] = await Promise.all([
    fetch(audioPath),
    fetch(timestampsPath),
  ])

  if (!audioRes.ok) {
    throw new Error(`Could not load audio: ${audioPath}`)
  }

  if (!timestampsRes.ok) {
    throw new Error(`Could not load timestamps: ${timestampsPath}`)
  }

  const [audioArrayBuffer, timestamps] = await Promise.all([
    audioRes.arrayBuffer(),
    timestampsRes.json(),
  ])

  const audioBuffer =
    await activeHead.audioCtx.decodeAudioData(audioArrayBuffer)

  const safeTimestamps = isMonotonic(timestamps) ? timestamps : []

  if (!isMonotonic(timestamps)) {
    console.warn(
      `Non-monotonic timestamps detected for ${audioPath}; falling back to plain caption / no gesture sync.`,
    )
  }

  const words = safeTimestamps.map((item) => normalizeWord(item.word))
  const wtimes = safeTimestamps.map((item) => item.start * 1000)
  const wdurations = safeTimestamps.map(
    (item) => (item.end - item.start) * 1000,
  )

  const runId = ++subtitleRunId
  const subtitleTimers = createSubtitleTimers({
    timestamps: safeTimestamps,
    runId,
    onSubtitle,
  })

  if (safeTimestamps.length === 0) {
    onSubtitle?.('')
  }

  const { markers, mtimes } = buildGestureMarkers({
    audioPath,
    timestamps: safeTimestamps,
    wtimes,
    activeHead,
    character,
    gesturesEnabled: gestures,
  })

  activeHead.stopGesture()

  // Start any visual animations at the same time as the audio.
  onPlaybackStart?.()

  activeHead.speakAudio(
    {
      audio: audioBuffer,
      words,
      wtimes,
      wdurations,
      markers,
      mtimes,
    },
    { isRaw: true },
    null,
  )

  return new Promise((resolve) => {
    setTimeout(() => {
      subtitleTimers.forEach(clearTimeout)

      if (runId === subtitleRunId) {
        onSubtitle?.('')
      }

      resolve()
    }, audioBuffer.duration * 1000)
  })
}

// ============================================================
// Lighting / focus
// ============================================================

export async function focusCharacter(character) {
  if (character === 1) {
    head.setLighting({
      lightDirectIntensity: 45, // Dim directional light,
      lightSpotIntensity: 45,
    })
    head1.setLighting({
      lightDirectIntensity: 0, // Dim directional light
    })
    document.querySelector('#virtualcompanion > canvas').classList.add('dim')

    document.querySelector('#virtualdoctor > canvas').classList.remove('dim')
  } else if (character === 2) {
    head.setLighting({
      lightDirectIntensity: 0, // Dim directional light
    })
    head1.setLighting({
      lightDirectIntensity: 45, // Dim directional light
      lightSpotIntensity: 45,
    })
    document.querySelector('#virtualcompanion > canvas').classList.remove('dim')
    document.querySelector('#virtualdoctor > canvas').classList.add('dim')
  }
}
