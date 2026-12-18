import React, { useEffect, useMemo, useState } from 'react'
import logo from '../assets/logo-transparent.png'
import '../css/SelectTopics.css'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faCheck, faArrowRight } from '@fortawesome/free-solid-svg-icons'
import { useNavigate, useSearchParams } from 'react-router'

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

const TOPICS = [
  'Who pays for the cost of a clinical trial?',
  'Will taking part in a clinical trial help me?',
  'Are there ways to deal with transportation and financial issues?',
  'Will my own doctor know what happens to me when I am on a clinical trial?',
  'Will I have side effects on a clinical trial?',
  'Will I get good care if I take part in a clinical trial?',
]

const MAX_TOPICS = 3

const CONDITION_NAMES = {
  1: 'Single Info Only',
  2: 'Single Combined',
  3: 'Multiple',
}

const CONDITION_SINGLE_INFO = 1
const CONDITION_SINGLE_COMBINED = 2
const CONDITION_MULTIPLE = 3

function shuffleArray(array) {
  const shuffled = [...array]

  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }

  return shuffled
}

export default function SelectTopics() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const participantId =
    searchParams.get('id') ||
    searchParams.get('PROLIFIC_PID') ||
    'test-participant'

  const condition = Number(searchParams.get('c') ?? 0)

  const isSingleAgent =
    condition === CONDITION_SINGLE_INFO ||
    condition === CONDITION_SINGLE_COMBINED

  const SESSION_KEY = `studySession-${participantId}-${condition}`

  const [selectedTopics, setSelectedTopics] = useState([])
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (entryLogPromiseRef.current) return

    async function logEntry() {
      try {
        const body = JSON.stringify({
          participant_id: participantId,
          c: condition,
          condition_name: CONDITION_NAMES[condition],
        })

        const response = await fetch(
          `${BASE_URL}/logs/log-conversation-entered`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-amz-content-sha256': await sha256Hex(body),
            },
            body: body,
          },
        )

        if (!response.ok) {
          throw new Error(`Entry logging failed: ${response.status}`)
        }

        console.log('Conversation entry logged')
        return true
      } catch (error) {
        console.error('Could not log conversation entry:', error)
        entryLogPromiseRef.current = null
        return false
      }
    }

    entryLogPromiseRef.current = logEntry()
  }, [participantId, condition])

  const topics = useMemo(() => shuffleArray(TOPICS), [])

  const handleTopicClick = (topic) => {
    if (selectedTopics.includes(topic)) {
      setSelectedTopics((prev) =>
        prev.filter((selectedTopic) => selectedTopic !== topic),
      )
      return
    }

    if (selectedTopics.length < MAX_TOPICS) {
      setSelectedTopics((prev) => [...prev, topic])
    }
  }

  const handleContinue = async () => {
    if (selectedTopics.length !== MAX_TOPICS || saving) return

    try {
      setSaving(true)

      const response = await fetch(`${BASE_URL}/jordan/topics`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          participant_id: participantId,
          selected_topics: selectedTopics,
          condition,
        }),
      })

      if (!response.ok) {
        throw new Error(`Saving topics failed: ${response.status}`)
      }

      const data = await response.json()

      console.log('Topics saved:', data)

      const logResponse = await fetch(`${BASE_URL}/logs/log-selected-topics`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          participant_id: participantId,
          selected_topics: selectedTopics,
        }),
      })

      if (!logResponse.ok) {
        throw new Error(`Logging selected topics failed: ${logResponse.status}`)
      }

      const logData = await logResponse.json()

      console.log('Selected topics logged:', logData)

      // Save locally too so the frontend can access them immediately
      const existingSession = JSON.parse(
        sessionStorage.getItem(SESSION_KEY) || '{}',
      )

      sessionStorage.setItem(
        SESSION_KEY,
        JSON.stringify({
          ...existingSession,
          participantId,
          condition,
          selectedTopics,
        }),
      )

      // Preserve participant/condition query params
      navigate(`/conversation?${searchParams.toString()}`)
    } catch (error) {
      console.error('Could not save selected topics:', error)
      setSaving(false)
    }
  }

  return (
    <div className="select-topics-page">
      <div className="select-topics-logo-header">
        <img src={logo} className="logo" alt="Study logo" />
        <h2>Clinical Trials Education</h2>
        {!isSingleAgent ? (
          <h1>Chat with Virtual Characters</h1>
        ) : (
          <h1>Chat with a Virtual Character</h1>
        )}
      </div>

      <main className="select-topics-container">
        <header className="select-topics-header">
          <p>
            Please select <b>{MAX_TOPICS} topics</b> from the options below that
            you'd like to discuss. Think about your own experiences with cancer
            and what you would like to understand about clinical trials.
            <br />
            <br />
            Then, click the <b>Continue</b> button at the bottom.
          </p>
        </header>

        <div className="select-topics-grid">
          {topics.map((topic) => {
            const isSelected = selectedTopics.includes(topic)

            const selectionLimitReached =
              selectedTopics.length >= MAX_TOPICS && !isSelected

            return (
              <button
                key={topic}
                type="button"
                className={`topic-option ${
                  isSelected ? 'topic-option-selected' : ''
                }`}
                onClick={() => handleTopicClick(topic)}
                disabled={selectionLimitReached}
                aria-pressed={isSelected}
              >
                <span
                  className={`topic-checkbox ${
                    isSelected ? 'topic-checkbox-selected' : ''
                  }`}
                  aria-hidden="true"
                >
                  {isSelected && <FontAwesomeIcon icon={faCheck} />}
                </span>

                <span className="topic-option-text">{topic}</span>
              </button>
            )
          })}
        </div>

        <footer className="select-topics-footer">
          <span className="select-topics-selection-summary">
            <div className="select-topics-status">
              <strong>{selectedTopics.length}</strong>
              <span> of {MAX_TOPICS} selected</span>
            </div>
          </span>

          <button
            type="button"
            className="cssbuttons-io-button"
            onClick={handleContinue}
            disabled={selectedTopics.length !== MAX_TOPICS || saving}
          >
            {saving ? (
              <span className="button-loading">
                Saving
                <span className="button-loading-dots" aria-hidden="true">
                  <span>.</span>
                  <span>.</span>
                  <span>.</span>
                </span>
              </span>
            ) : (
              'Continue'
            )}

            <span className="icon">
              <FontAwesomeIcon icon={faArrowRight} size="xs" />
            </span>
          </button>
        </footer>
      </main>
    </div>
  )
}
