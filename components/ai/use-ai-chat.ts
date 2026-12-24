// components/ai/use-ai-chat.ts

'use client'

import { useState, useRef, useCallback } from 'react'

export type ChatMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  createdAt: Date
}

const GENERIC_ERROR = 'Gagal terhubung dengan asisten AI. Silakan coba lagi.'

/** Error whose message was written for visitors and is safe to display. */
class ChatError extends Error {}

export function useAIChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const abortControllerRef = useRef<AbortController | null>(null)

  const stopGeneration = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort()
      abortControllerRef.current = null
      setIsLoading(false)
    }
  }, [])

  const clearMessages = useCallback(() => {
    stopGeneration()
    setMessages([])
    setError(null)
  }, [stopGeneration])

  const sendMessage = useCallback(
    async (textToSend?: string) => {
      const messageContent = (textToSend ?? input).trim()
      if (!messageContent || isLoading) return

      setError(null)
      setInput('')

      const userMessage: ChatMessage = {
        id: `user-${Date.now()}`,
        role: 'user',
        content: messageContent,
        createdAt: new Date(),
      }

      const assistantMessageId = `assistant-${Date.now()}`
      const newMessages = [...messages, userMessage]
      // The empty assistant message shows the typing indicator while the
      // server waits for the model's first token.
      setMessages([
        ...newMessages,
        {
          id: assistantMessageId,
          role: 'assistant',
          content: '',
          createdAt: new Date(),
        },
      ])
      setIsLoading(true)

      const controller = new AbortController()
      abortControllerRef.current = controller

      try {
        const apiMessages = newMessages.map((m) => ({
          role: m.role,
          content: m.content,
        }))

        const response = await fetch('/api/ai', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ messages: apiMessages }),
          signal: controller.signal,
        })

        if (!response.ok) {
          const errData = await response.json().catch(() => ({}))
          throw new ChatError(errData.error || GENERIC_ERROR)
        }

        if (!response.body) {
          throw new ChatError(GENERIC_ERROR)
        }

        const reader = response.body.getReader()
        const decoder = new TextDecoder()
        let accumulatedText = ''

        while (true) {
          const { done, value } = await reader.read()
          if (done) break

          const chunk = decoder.decode(value, { stream: true })
          accumulatedText += chunk

          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === assistantMessageId
                ? { ...msg, content: accumulatedText }
                : msg,
            ),
          )
        }
      } catch (err: unknown) {
        // Drop the placeholder when no answer arrived (error or stop).
        setMessages((prev) =>
          prev.filter((m) => m.id !== assistantMessageId || m.content),
        )
        if (err instanceof Error && err.name === 'AbortError') {
          // User aborted generation — silent
          return
        }
        setError(err instanceof ChatError ? err.message : GENERIC_ERROR)
      } finally {
        setIsLoading(false)
        abortControllerRef.current = null
      }
    },
    [input, isLoading, messages],
  )

  return {
    messages,
    input,
    setInput,
    isLoading,
    error,
    sendMessage,
    stopGeneration,
    clearMessages,
  }
}
