/**
 * Media-library adapter for AI Usage Observatory dual-write.
 * Shared transport lives in `@nikolausstoll/ai-observatory-client`.
 * Never throws; missing URL/key is a no-op.
 *
 * Observatory dimensions (strings are opaque to Observatory):
 * - feature = stable product area / capability
 * - operation = kind of AI work inside that area
 * - operationId = one concrete execution
 * - applicationVersion = app release (backend package.json)
 * - promptId / promptVersion = which exact prompt text (see `constants/promptRegistry.js`)
 * - subjectId / subjectLabel = optional domain object (ISBN / book title, etc.)
 *
 * usage_kind → { feature, operation }:
 * | usage_kind                   | feature               | operation                 |
 * |------------------------------|-----------------------|---------------------------|
 * | movie_whats_next             | media-recommendation  | movie-whats-next          |
 * | movie_new_recommendation     | media-recommendation  | movie-new-recommendation  |
 * | series_whats_next            | media-recommendation  | series-whats-next         |
 * | series_new_recommendation    | media-recommendation  | series-new-recommendation |
 * | game_whats_next              | media-recommendation  | game-whats-next           |
 * | game_new_recommendation      | media-recommendation  | game-new-recommendation   |
 * | *_legacy_suggestion          | media-recommendation  | {media}-legacy-suggestion |
 * | book_prepare_normalization   | book-preparation      | isbn-normalization        |
 * | book_prepare_web_search      | book-preparation      | web-search-fallback       |
 * | (unknown / other)            | media-unknown         | kebab(usage_kind)         |
 */

import { createRequire } from 'node:module'
import {
  buildEvent,
  createObservatoryClient,
  resolveEnvironment,
} from '@nikolausstoll/ai-observatory-client'
import { resolvePromptMeta } from '../constants/promptRegistry.js'

export { resolveEnvironment as resolveObservatoryEnvironment }

const require = createRequire(import.meta.url)

/**
 * Media Library release version sent as Observatory `applicationVersion`.
 * @returns {string}
 */
export function resolveApplicationVersion() {
  try {
    const pkg = require('../../package.json')
    if (pkg?.version != null && String(pkg.version).trim() !== '') {
      return String(pkg.version).trim()
    }
  } catch {
    // ignore
  }
  return 'unknown'
}

/** @type {Readonly<Record<string, { feature: string, operation: string }>>} */
const USAGE_KIND_FEATURE_OPERATION = Object.freeze({
  movie_whats_next: { feature: 'media-recommendation', operation: 'movie-whats-next' },
  movie_new_recommendation: { feature: 'media-recommendation', operation: 'movie-new-recommendation' },
  series_whats_next: { feature: 'media-recommendation', operation: 'series-whats-next' },
  series_new_recommendation: { feature: 'media-recommendation', operation: 'series-new-recommendation' },
  game_whats_next: { feature: 'media-recommendation', operation: 'game-whats-next' },
  game_new_recommendation: { feature: 'media-recommendation', operation: 'game-new-recommendation' },
  game_legacy_suggestion: { feature: 'media-recommendation', operation: 'game-legacy-suggestion' },
  movie_legacy_suggestion: { feature: 'media-recommendation', operation: 'movie-legacy-suggestion' },
  series_legacy_suggestion: { feature: 'media-recommendation', operation: 'series-legacy-suggestion' },
  book_prepare_normalization: { feature: 'book-preparation', operation: 'isbn-normalization' },
  book_prepare_web_search: { feature: 'book-preparation', operation: 'web-search-fallback' },
})

/**
 * Map local usage_kind → Observatory feature + operation.
 *
 * @param {string|null|undefined} usageKind
 * @returns {{ feature: string, operation: string }}
 */
export function mapUsageKindToFeatureOperation(usageKind) {
  const kind =
    usageKind != null && String(usageKind).trim() !== ''
      ? String(usageKind).trim()
      : 'unknown'

  const mapped = USAGE_KIND_FEATURE_OPERATION[kind]
  if (mapped) return { feature: mapped.feature, operation: mapped.operation }

  if (kind === 'unknown') {
    return { feature: 'media-unknown', operation: 'unknown' }
  }

  const kebab = kind.replace(/_/g, '-')
  return { feature: 'media-unknown', operation: kebab }
}

/**
 * @param {unknown} responseJson
 * @returns {"success"|"error"}
 */
export function resolveObservatoryStatus(responseJson) {
  if (
    responseJson != null &&
    typeof responseJson === 'object' &&
    !Array.isArray(responseJson)
  ) {
    if ('error' in /** @type {Record<string, unknown>} */ (responseJson)) {
      return 'error'
    }
  }
  return 'success'
}

/**
 * @param {unknown} value
 * @returns {unknown}
 */
function tryParseJson(value) {
  if (typeof value !== 'string') return value
  const trimmed = value.trim()
  if (!trimmed) return value
  try {
    return JSON.parse(trimmed)
  } catch {
    return value
  }
}

/**
 * @param {unknown} requestJson
 * @returns {import('@nikolausstoll/ai-observatory-client').ObservatoryRequestResponse|undefined}
 */
export function buildObservatoryRequest(requestJson) {
  if (requestJson == null) return undefined
  if (typeof requestJson === 'string' && requestJson.trim() === '') return undefined
  return { raw: tryParseJson(requestJson) }
}

/**
 * @param {unknown} responseJson
 * @returns {import('@nikolausstoll/ai-observatory-client').ObservatoryRequestResponse|undefined}
 */
export function buildObservatoryResponsePayload(responseJson) {
  if (responseJson == null) return undefined
  if (typeof responseJson === 'string') {
    const parsed = tryParseJson(responseJson)
    if (parsed !== responseJson && typeof parsed === 'object') {
      return { output: parsed }
    }
    return { raw: responseJson }
  }
  return { output: responseJson }
}

/**
 * Chat Completions (`prompt_tokens`) and Responses API (`input_tokens`).
 * @param {object|null|undefined} usage
 * @returns {number|null}
 */
function resolveInputTokens(usage) {
  if (!usage || typeof usage !== 'object') return null
  if (usage.prompt_tokens != null) return Number(usage.prompt_tokens)
  if (usage.input_tokens != null) return Number(usage.input_tokens)
  return null
}

/**
 * @param {object|null|undefined} usage
 * @returns {number|null}
 */
function resolveOutputTokens(usage) {
  if (!usage || typeof usage !== 'object') return null
  if (usage.completion_tokens != null) return Number(usage.completion_tokens)
  if (usage.output_tokens != null) return Number(usage.output_tokens)
  return null
}

/**
 * @param {object|null|undefined} usage
 * @returns {number|null}
 */
function resolveTotalTokens(usage) {
  if (!usage || typeof usage !== 'object') return null
  if (usage.total_tokens != null) return Number(usage.total_tokens)
  const input = resolveInputTokens(usage)
  const output = resolveOutputTokens(usage)
  if (input == null && output == null) return null
  return (input ?? 0) + (output ?? 0)
}

/**
 * Cache reads. Chat Completions: prompt_tokens_details.cached_tokens;
 * Responses API: input_tokens_details.cached_tokens.
 * @param {object|null|undefined} usage
 * @returns {number|null}
 */
function resolveCachedInputTokens(usage) {
  if (!usage || typeof usage !== 'object') return null
  if (usage.cachedInputTokens != null) return Number(usage.cachedInputTokens)
  const chatDetails = usage.prompt_tokens_details
  if (chatDetails != null && typeof chatDetails === 'object' && chatDetails.cached_tokens != null) {
    return Number(chatDetails.cached_tokens)
  }
  const responsesDetails = usage.input_tokens_details
  if (
    responsesDetails != null &&
    typeof responsesDetails === 'object' &&
    responsesDetails.cached_tokens != null
  ) {
    return Number(responsesDetails.cached_tokens)
  }
  return null
}

/**
 * Cache writes (subset of inputTokens). Chat Completions:
 * prompt_tokens_details.cache_write_tokens; Responses API:
 * input_tokens_details.cache_write_tokens.
 * @param {object|null|undefined} usage
 * @returns {number|null}
 */
function resolveCacheWriteTokens(usage) {
  if (!usage || typeof usage !== 'object') return null
  if (usage.cacheWriteTokens != null) return Number(usage.cacheWriteTokens)
  const chatDetails = usage.prompt_tokens_details
  if (
    chatDetails != null &&
    typeof chatDetails === 'object' &&
    chatDetails.cache_write_tokens != null
  ) {
    return Number(chatDetails.cache_write_tokens)
  }
  const responsesDetails = usage.input_tokens_details
  if (
    responsesDetails != null &&
    typeof responsesDetails === 'object' &&
    responsesDetails.cache_write_tokens != null
  ) {
    return Number(responsesDetails.cache_write_tokens)
  }
  return null
}

/**
 * @param {object|null|undefined} usage
 * @returns {number|null}
 */
function resolveReasoningTokens(usage) {
  if (!usage || typeof usage !== 'object') return null
  if (usage.reasoningTokens != null) return Number(usage.reasoningTokens)
  const chatDetails = usage.completion_tokens_details
  if (
    chatDetails != null &&
    typeof chatDetails === 'object' &&
    chatDetails.reasoning_tokens != null
  ) {
    return Number(chatDetails.reasoning_tokens)
  }
  const responsesDetails = usage.output_tokens_details
  if (
    responsesDetails != null &&
    typeof responsesDetails === 'object' &&
    responsesDetails.reasoning_tokens != null
  ) {
    return Number(responsesDetails.reasoning_tokens)
  }
  return null
}

/**
 * Prefer explicit meta.webSearchCalls (counted from Responses `output`
 * `web_search_call` items). Fall back to usage.webSearchCalls when present.
 * @param {object|null|undefined} usage
 * @param {{ webSearchCalls?: number|null }} [meta]
 * @returns {number|null}
 */
function resolveWebSearchCalls(usage, meta = {}) {
  if (meta.webSearchCalls != null && Number.isFinite(Number(meta.webSearchCalls))) {
    return Number(meta.webSearchCalls)
  }
  if (usage && typeof usage === 'object' && usage.webSearchCalls != null) {
    return Number(usage.webSearchCalls)
  }
  return null
}

/**
 * @param {unknown} value
 * @returns {string|undefined}
 */
export function normalizeSubjectLabel(value) {
  if (value == null) return undefined
  const trimmed = String(value).trim()
  return trimmed !== '' ? trimmed : undefined
}

/**
 * @param {{ subjectId?: string|null, subjectLabel?: string|null }} [meta]
 * @returns {{ subjectId?: string, subjectLabel?: string }}
 */
export function resolveObservatorySubject(meta = {}) {
  /** @type {{ subjectId?: string, subjectLabel?: string }} */
  const subject = {}

  const explicitId =
    meta.subjectId != null && String(meta.subjectId).trim() !== ''
      ? String(meta.subjectId).trim()
      : undefined
  if (explicitId !== undefined) subject.subjectId = explicitId

  const label = normalizeSubjectLabel(meta.subjectLabel)
  if (label !== undefined) subject.subjectLabel = label

  return subject
}

/**
 * @param {object} params
 * @param {object|null|undefined} params.usage
 * @param {unknown} params.responseJson
 * @param {{
 *   model?: string|null,
 *   reportedModel?: string|null,
 *   usage_kind?: string|null,
 *   request_json?: unknown,
 *   observatory_request?: unknown,
 *   requestConfig?: Record<string, unknown>|null,
 *   durationMs?: number|null,
 *   webSearchCalls?: number|null,
 *   subjectId?: string|null,
 *   subjectLabel?: string|null,
 *   metadata?: Record<string, unknown>|null,
 * }} params.meta
 */
export function buildObservatoryEvent({ usage, responseJson, meta = {} }) {
  const { feature, operation } = mapUsageKindToFeatureOperation(meta.usage_kind)
  const { subjectId, subjectLabel } = resolveObservatorySubject(meta)
  const subjectPart = subjectId != null ? subjectId : 'none'
  const status = resolveObservatoryStatus(responseJson)
  const requestedModel =
    meta.model != null && String(meta.model).trim() !== ''
      ? String(meta.model)
      : 'unknown'

  /** @type {import('@nikolausstoll/ai-observatory-client').ObservatoryEventInput} */
  const partial = {
    feature,
    operation,
    operationId: `${feature}:${subjectPart}:${operation}`,
    status,
    provider: 'openai',
    requestedModel,
    applicationVersion: resolveApplicationVersion(),
  }

  if (subjectId !== undefined || subjectLabel !== undefined) {
    partial.subject = {}
    if (subjectId !== undefined) partial.subject.id = subjectId
    if (subjectLabel !== undefined) partial.subject.label = subjectLabel
  }

  const promptMeta = resolvePromptMeta(meta.usage_kind)
  if (promptMeta) {
    partial.promptId = promptMeta.promptId
    partial.promptVersion = String(promptMeta.promptVersion)
  }

  if (meta.durationMs != null && Number.isFinite(Number(meta.durationMs))) {
    partial.durationMs = Number(meta.durationMs)
  }

  if (meta.reportedModel != null && String(meta.reportedModel).trim() !== '') {
    partial.reportedModel = String(meta.reportedModel).trim()
  }

  if (meta.requestConfig != null && typeof meta.requestConfig === 'object') {
    partial.requestConfig = meta.requestConfig
  }

  const event = buildEvent(partial)
  event.operationId = `${feature}:${subjectPart}:${operation}:${event.eventId}`

  if (usage || resolveWebSearchCalls(usage, meta) != null) {
    event.usage = {
      inputTokens: resolveInputTokens(usage),
      outputTokens: resolveOutputTokens(usage),
      totalTokens: resolveTotalTokens(usage),
      cachedInputTokens: resolveCachedInputTokens(usage),
      cacheWriteTokens: resolveCacheWriteTokens(usage),
      reasoningTokens: resolveReasoningTokens(usage),
      webSearchCalls: resolveWebSearchCalls(usage, meta),
      rawUsage: usage && typeof usage === 'object'
        ? /** @type {Record<string, unknown>} */ (usage)
        : undefined,
    }
  }

  const request = resolveObservatoryRequestPayload(meta)
  if (request) event.request = request

  const response = buildObservatoryResponsePayload(responseJson)
  if (response) event.response = response

  if (meta.metadata != null && typeof meta.metadata === 'object') {
    event.metadata = meta.metadata
  }

  if (status === 'error' && responseJson != null && typeof responseJson === 'object') {
    const errObj = /** @type {Record<string, unknown>} */ (responseJson)
    event.error = {
      message: errObj.error != null ? String(errObj.error) : 'error',
    }
  }

  return event
}

/**
 * Prefer `observatory_request` (Observatory-only) over persisted `request_json`.
 * @param {{ request_json?: unknown, observatory_request?: unknown }} [meta]
 * @returns {import('@nikolausstoll/ai-observatory-client').ObservatoryRequestResponse|undefined}
 */
function resolveObservatoryRequestPayload(meta = {}) {
  if (meta.observatory_request != null) {
    const value = meta.observatory_request
    if (
      value != null &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      ('input' in value || 'raw' in value || 'output' in value || 'metadata' in value)
    ) {
      return /** @type {import('@nikolausstoll/ai-observatory-client').ObservatoryRequestResponse} */ (
        value
      )
    }
    return { input: value }
  }
  return buildObservatoryRequest(meta.request_json)
}

/**
 * POST one event. Resolves silently on any failure.
 * @param {import('@nikolausstoll/ai-observatory-client').ObservatoryEvent} event
 * @returns {Promise<void>}
 */
export async function postObservatoryEvent(event) {
  await createObservatoryClient().postEvent(event)
}

/**
 * Fire-and-forget dual-write after an OpenAI call.
 * Missing URL/key is a no-op. Failures never throw to callers.
 * @param {object} params
 * @param {object|null|undefined} params.usage
 * @param {unknown} params.responseJson
 * @param {{
 *   model?: string|null,
 *   reportedModel?: string|null,
 *   usage_kind?: string|null,
 *   request_json?: unknown,
 *   observatory_request?: unknown,
 *   requestConfig?: Record<string, unknown>|null,
 *   durationMs?: number|null,
 *   webSearchCalls?: number|null,
 *   subjectId?: string|null,
 *   subjectLabel?: string|null,
 *   metadata?: Record<string, unknown>|null,
 * }} [params.meta]
 */
export function reportAiUsageToObservatory({ usage, responseJson, meta = {} }) {
  try {
    const client = createObservatoryClient()
    if (!client.enabled) return
    const event = buildObservatoryEvent({ usage, responseJson, meta })
    void client.postEvent(event).catch((err) => {
      console.warn(
        '[ai-observatory] report failed:',
        err instanceof Error ? err.message : err,
      )
    })
  } catch (err) {
    console.warn(
      '[ai-observatory] report failed:',
      err instanceof Error ? err.message : err,
    )
  }
}
