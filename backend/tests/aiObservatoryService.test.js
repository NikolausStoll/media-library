import { describe, it, afterEach } from 'node:test'
import assert from 'node:assert/strict'

describe('aiObservatoryService', () => {
  afterEach(() => {
    delete process.env.AI_OBSERVATORY_URL
    delete process.env.AI_OBSERVATORY_API_KEY
    delete process.env.NODE_ENV
  })

  it('mapUsageKindToFeatureOperation separates feature and operation for known kinds', async () => {
    const { mapUsageKindToFeatureOperation } = await import('../src/services/aiObservatoryService.js')

    assert.deepEqual(mapUsageKindToFeatureOperation('movie_whats_next'), {
      feature: 'media-recommendation',
      operation: 'movie-whats-next',
    })
    assert.deepEqual(mapUsageKindToFeatureOperation('book_prepare_normalization'), {
      feature: 'book-preparation',
      operation: 'isbn-normalization',
    })
    assert.deepEqual(mapUsageKindToFeatureOperation('book_prepare_web_search'), {
      feature: 'book-preparation',
      operation: 'web-search-fallback',
    })
    assert.deepEqual(mapUsageKindToFeatureOperation('game_legacy_suggestion'), {
      feature: 'media-recommendation',
      operation: 'game-legacy-suggestion',
    })
    assert.deepEqual(mapUsageKindToFeatureOperation(null), {
      feature: 'media-unknown',
      operation: 'unknown',
    })
    assert.deepEqual(mapUsageKindToFeatureOperation('some_future_kind'), {
      feature: 'media-unknown',
      operation: 'some-future-kind',
    })
  })

  it('resolveObservatoryStatus treats response.error as error', async () => {
    const { resolveObservatoryStatus } = await import('../src/services/aiObservatoryService.js')
    assert.equal(resolveObservatoryStatus({ error: 'boom' }), 'error')
    assert.equal(resolveObservatoryStatus({ ok: true }), 'success')
    assert.equal(resolveObservatoryStatus(null), 'success')
  })

  it('buildObservatoryEvent maps tokens and required fields', async () => {
    process.env.NODE_ENV = 'test'
    const {
      buildObservatoryEvent,
      resolveApplicationVersion,
    } = await import('../src/services/aiObservatoryService.js')
    const event = buildObservatoryEvent({
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
      responseJson: { suggestion: 'Inception' },
      meta: { model: 'gpt-4o-mini', usage_kind: 'movie_whats_next' },
    })

    assert.equal(typeof event.eventId, 'string')
    assert.match(event.eventId, /^[0-9a-f-]{36}$/i)
    assert.equal(event.provider, 'openai')
    assert.equal(event.feature, 'media-recommendation')
    assert.equal(event.operation, 'movie-whats-next')
    assert.match(event.operationId, /^media-recommendation:none:movie-whats-next:[0-9a-f-]{36}$/i)
    assert.equal(event.status, 'success')
    assert.equal(event.environment, 'test')
    assert.equal(event.requestedModel, 'gpt-4o-mini')
    assert.equal(event.applicationVersion, resolveApplicationVersion())
    assert.equal(event.promptId, 'movie-whats-next')
    assert.equal(event.promptVersion, '1')
    assert.equal(event.subjectId, undefined)
    assert.deepEqual(event.usage, {
      inputTokens: 10,
      outputTokens: 5,
      totalTokens: 15,
      cachedInputTokens: null,
      cacheWriteTokens: null,
      reasoningTokens: null,
      webSearchCalls: null,
      rawUsage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
    })
    assert.deepEqual(event.response, { output: { suggestion: 'Inception' } })
  })

  it('buildObservatoryEvent maps Responses API usage, cache writes, and web search calls', async () => {
    process.env.NODE_ENV = 'test'
    const { buildObservatoryEvent } = await import('../src/services/aiObservatoryService.js')
    const openaiUsage = {
      input_tokens: 2006,
      output_tokens: 300,
      total_tokens: 2306,
      input_tokens_details: {
        cached_tokens: 1920,
        cache_write_tokens: 1261,
      },
      output_tokens_details: { reasoning_tokens: 50 },
    }
    const event = buildObservatoryEvent({
      usage: openaiUsage,
      responseJson: { draft: { title: 'Dune' } },
      meta: {
        model: 'gpt-4o-mini',
        usage_kind: 'book_prepare_web_search',
        durationMs: 1843,
        subjectId: '9780441172719',
        subjectLabel: 'Dune',
        metadata: { isbn: '9780441172719' },
        webSearchCalls: 2,
      },
    })

    assert.equal(event.feature, 'book-preparation')
    assert.equal(event.operation, 'web-search-fallback')
    assert.equal(event.subjectId, '9780441172719')
    assert.equal(event.subjectLabel, 'Dune')
    assert.equal(event.durationMs, 1843)
    assert.equal(event.promptId, 'book-web-search-fallback')
    assert.deepEqual(event.usage, {
      inputTokens: 2006,
      outputTokens: 300,
      totalTokens: 2306,
      cachedInputTokens: 1920,
      cacheWriteTokens: 1261,
      reasoningTokens: 50,
      webSearchCalls: 2,
      rawUsage: openaiUsage,
    })
    assert.deepEqual(event.metadata, { isbn: '9780441172719' })
    assert.match(event.operationId, /^book-preparation:9780441172719:web-search-fallback:[0-9a-f-]{36}$/i)
  })

  it('buildObservatoryEvent maps Chat Completions cache_write_tokens', async () => {
    process.env.NODE_ENV = 'test'
    const { buildObservatoryEvent } = await import('../src/services/aiObservatoryService.js')
    const openaiUsage = {
      prompt_tokens: 1500,
      completion_tokens: 40,
      total_tokens: 1540,
      prompt_tokens_details: {
        cached_tokens: 100,
        cache_write_tokens: 800,
      },
    }
    const event = buildObservatoryEvent({
      usage: openaiUsage,
      responseJson: { suggestion: 'Hades' },
      meta: { model: 'gpt-4o-mini', usage_kind: 'game_whats_next' },
    })

    assert.equal(event.usage.cachedInputTokens, 100)
    assert.equal(event.usage.cacheWriteTokens, 800)
    assert.equal(event.usage.webSearchCalls, null)
  })

  it('buildObservatoryEvent sets error status from response.error', async () => {
    process.env.NODE_ENV = 'test'
    const { buildObservatoryEvent } = await import('../src/services/aiObservatoryService.js')
    const event = buildObservatoryEvent({
      usage: null,
      responseJson: { error: 'timeout' },
      meta: { model: 'gpt-4o-mini', usage_kind: 'game_whats_next' },
    })

    assert.equal(event.status, 'error')
    assert.deepEqual(event.error, { message: 'timeout' })
  })

  it('reportAiUsageToObservatory is a no-op without URL/key', async () => {
    const { reportAiUsageToObservatory } = await import('../src/services/aiObservatoryService.js')
    const originalFetch = globalThis.fetch
    let called = false
    globalThis.fetch = async () => {
      called = true
      return new Response('{}', { status: 200 })
    }
    try {
      reportAiUsageToObservatory({
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        responseJson: {},
        meta: { model: 'm', usage_kind: 'movie_whats_next' },
      })
      await new Promise((r) => setTimeout(r, 20))
      assert.equal(called, false)
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  it('reportAiUsageToObservatory POSTs the event when configured', async () => {
    process.env.AI_OBSERVATORY_URL = 'http://obs.example'
    process.env.AI_OBSERVATORY_API_KEY = 'obs_key'
    process.env.NODE_ENV = 'test'

    const { reportAiUsageToObservatory } = await import('../src/services/aiObservatoryService.js')
    const originalFetch = globalThis.fetch
    /** @type {Array<{ url: string, init?: RequestInit }>} */
    const calls = []
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), init })
      return new Response(JSON.stringify({ received: true, duplicate: false }), { status: 200 })
    }
    try {
      reportAiUsageToObservatory({
        usage: { prompt_tokens: 2, completion_tokens: 1, total_tokens: 3 },
        responseJson: { suggestion: 'Hades' },
        meta: {
          model: 'gpt-4o-mini',
          usage_kind: 'game_whats_next',
          observatory_request: {
            input: { system: 'S', user: 'U' },
            metadata: { mediaType: 'game', mode: 'whats-next' },
          },
        },
      })
      await new Promise((r) => setTimeout(r, 80))
      assert.equal(calls.length, 1)
      assert.equal(calls[0].url, 'http://obs.example/api/v1/events')
      const eventBody = JSON.parse(String(calls[0].init?.body))
      assert.equal(eventBody.feature, 'media-recommendation')
      assert.equal(eventBody.operation, 'game-whats-next')
      assert.deepEqual(eventBody.request.input, { system: 'S', user: 'U' })
      const headers = /** @type {Record<string, string>} */ (calls[0].init?.headers)
      assert.equal(headers.Authorization, 'Bearer obs_key')
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  it('postObservatoryEvent swallows fetch errors', async () => {
    process.env.AI_OBSERVATORY_URL = 'http://obs.example'
    process.env.AI_OBSERVATORY_API_KEY = 'key'
    const { postObservatoryEvent } = await import('../src/services/aiObservatoryService.js')
    const originalFetch = globalThis.fetch
    globalThis.fetch = async () => {
      throw new Error('network down')
    }
    try {
      await postObservatoryEvent({ eventId: 'x' })
    } finally {
      globalThis.fetch = originalFetch
    }
  })
})
