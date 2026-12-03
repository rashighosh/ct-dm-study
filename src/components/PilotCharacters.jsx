import { useState, useRef, useEffect } from 'react'
import {
  initDoctorCharacter,
  initCompanionCharacter,
  disposeCharacters,
  prepareSpeech,
  playPreparedSpeech,
} from '../character.js'

const BASE_URL = 'http://127.0.0.1:8000'

export function PilotCharacters() {
  const [selectedCharacter, setSelectedCharacter] = useState('alex')
  const [characterLoading, setCharacterLoading] = useState(true)
  const [responseText, setResponseText] = useState('')
  const [userMessage, setUserMessage] = useState('')
  const [isGenerating, setIsGenerating] = useState(false)
  const [isSpeaking, setIsSpeaking] = useState(false)

  const characterRef = useRef(null)

  useEffect(() => {
    let cancelled = false

    async function loadCharacter() {
      setCharacterLoading(true)

      try {
        await disposeCharacters()

        if (cancelled || !characterRef.current) return

        const role = selectedCharacter === 'alex' ? 'doctor' : 'companion'

        const activeHead =
          role === 'doctor'
            ? await initDoctorCharacter(characterRef.current)
            : await initCompanionCharacter(
                characterRef.current,
                selectedCharacter,
              )

        const profile = NONVERBAL_PROFILES[role]

        Object.assign(activeHead.opt, profile.headMovement)

        for (const [name, value] of Object.entries(profile.facialExpression)) {
          activeHead.setBaselineValue(name, value)
        }
      } catch (error) {
        console.error('Error loading pilot character:', error)
      } finally {
        if (!cancelled) {
          setCharacterLoading(false)
        }
      }
    }

    loadCharacter()

    return () => {
      cancelled = true
    }
  }, [selectedCharacter])

  async function handleGenerate() {
    if (!userMessage.trim() || isGenerating || isSpeaking || characterLoading)
      return

    setIsGenerating(true)
    setResponseText('')

    try {
      const character = selectedCharacter === 'alex' ? 'doctor' : 'companion'

      const res = await fetch(`${BASE_URL}/study/pilot-generate-response`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          character,
          message: userMessage.trim(),
          topic: 'Getting Help with Participation',
        }),
      })

      if (!res.ok) {
        throw new Error(`Generation failed: ${res.status}`)
      }

      const data = await res.json()

      setResponseText(data.reply)
    } catch (error) {
      console.error('Error generating pilot response:', error)
    } finally {
      setIsGenerating(false)
    }
  }

  async function handleSpeak() {
    if (!responseText.trim() || characterLoading || isSpeaking || isGenerating)
      return

    setIsSpeaking(true)

    try {
      const character = selectedCharacter === 'alex' ? 'doctor' : 'companion'

      const prepared = await prepareSpeech(responseText.trim(), character)

      if (character === 'companion') {
        prepared.activeHead.playGesture('subtleNod', 1.2, false, 300)

        await new Promise((resolve) => setTimeout(resolve, 1300))
      }

      await playPreparedSpeech({
        prepared,
        gestureRole: character,
      })
    } catch (error) {
      console.error('Error speaking pilot response:', error)
    } finally {
      setIsSpeaking(false)
    }
  }
  return (
    <div style={{ padding: '20px' }}>
      <h1>Character Pilot Studio</h1>

      <select
        value={selectedCharacter}
        disabled={characterLoading || isGenerating || isSpeaking}
        onChange={(e) => setSelectedCharacter(e.target.value)}
      >
        {CHARACTERS.map((character) => (
          <option key={character.id} value={character.id}>
            {character.label}
          </option>
        ))}
      </select>

      {characterLoading && <p>Loading character...</p>}

      <div
        style={{
          display: 'flex',
          gap: '24px',
          alignItems: 'flex-start',
          marginTop: '20px',
          flexWrap: 'wrap',
        }}
      >
        {/* LEFT COLUMN: Character */}
        <div
          ref={characterRef}
          style={{
            width: '550px',
            height: '550px',
            flexShrink: 0,
            position: 'relative',
            background: '#f4f3ec',
          }}
        />

        {/* RIGHT COLUMN: Controls */}
        <div
          style={{
            flex: 1,
            minWidth: '280px',
            maxWidth: '550px',
          }}
        >
          {/* User message */}
          <div>
            <label>User message</label>

            <textarea
              value={userMessage}
              onChange={(e) => setUserMessage(e.target.value)}
              placeholder="Enter what the user would say..."
              rows={4}
              disabled={isGenerating || isSpeaking}
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '12px',
                marginTop: '8px',
                fontSize: '16px',
                resize: 'vertical',
              }}
            />

            <button
              onClick={handleGenerate}
              disabled={
                characterLoading ||
                isGenerating ||
                isSpeaking ||
                !userMessage.trim()
              }
            >
              {isGenerating ? 'Generating...' : 'Generate response'}
            </button>
          </div>

          {/* Character response */}
          <div style={{ marginTop: '20px' }}>
            <label>Character response</label>

            <textarea
              value={responseText}
              onChange={(e) => setResponseText(e.target.value)}
              placeholder="Generate or enter a character response..."
              rows={5}
              disabled={isSpeaking || isGenerating}
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '12px',
                marginTop: '8px',
                fontSize: '16px',
                resize: 'vertical',
              }}
            />

            <button
              onClick={handleSpeak}
              disabled={
                characterLoading ||
                isSpeaking ||
                isGenerating ||
                !responseText.trim()
              }
            >
              {isSpeaking ? 'Speaking...' : 'Speak response'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

const CHARACTERS = [
  { id: 'alex', label: 'Dr. Alex' },
  { id: 'jordan1', label: 'Jordan 1' },
  { id: 'jordan2', label: 'Jordan 2' },
  { id: 'jordan3', label: 'Jordan 3' },
  { id: 'jordan4', label: 'Jordan 4' },
]

const NONVERBAL_PROFILES = {
  doctor: {
    headMovement: {
      avatarIdleHeadMove: 0.25,
      avatarSpeakingHeadMove: 0.25,
    },
    facialExpression: {
      mouthSmile: -0.1,
      browInnerUp: 0,
    },
  },

  companion: {
    headMovement: {
      avatarIdleHeadMove: 0.7,
      avatarSpeakingHeadMove: 1,
    },
    facialExpression: {
      mouthSmile: 0,
      browInnerUp: 0.08,
    },
  },
}
