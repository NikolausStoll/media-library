/**
 * Observatory prompt identity (`promptId` + `promptVersion`) per local `usage_kind`.
 *
 * `promptVersion` is a **monotonic integer**, not SemVer. Observatory only needs to know
 * which exact prompt text produced an event. Start at 1 for the currently shipped text;
 * **increment by 1 whenever that prompt’s wording changes**.
 *
 * When editing a prompt, update the matching entry here in the same change.
 * See AGENTS.md → “Prompt versioning (Observatory)”.
 */

/** @typedef {{ promptId: string, promptVersion: number }} PromptMeta */

/** @type {Readonly<Record<string, PromptMeta>>} */
export const PROMPT_REGISTRY = Object.freeze({
  movie_whats_next: {
    promptId: 'movie-whats-next',
    promptVersion: 1,
  },
  movie_new_recommendation: {
    promptId: 'movie-new-recommendation',
    promptVersion: 1,
  },
  series_whats_next: {
    promptId: 'series-whats-next',
    promptVersion: 1,
  },
  series_new_recommendation: {
    promptId: 'series-new-recommendation',
    promptVersion: 1,
  },
  game_whats_next: {
    promptId: 'game-whats-next',
    promptVersion: 1,
  },
  game_new_recommendation: {
    promptId: 'game-new-recommendation',
    promptVersion: 1,
  },
  game_legacy_suggestion: {
    promptId: 'media-legacy-suggestion',
    promptVersion: 1,
  },
  movie_legacy_suggestion: {
    promptId: 'media-legacy-suggestion',
    promptVersion: 1,
  },
  series_legacy_suggestion: {
    promptId: 'media-legacy-suggestion',
    promptVersion: 1,
  },
  book_prepare_normalization: {
    promptId: 'book-isbn-normalization',
    promptVersion: 1,
  },
  book_prepare_web_search: {
    promptId: 'book-web-search-fallback',
    promptVersion: 1,
  },
})

/**
 * @param {string|null|undefined} usageKind
 * @returns {PromptMeta|null}
 */
export function resolvePromptMeta(usageKind) {
  if (usageKind == null || String(usageKind).trim() === '') return null
  const kind = String(usageKind).trim()
  return PROMPT_REGISTRY[kind] ?? null
}
