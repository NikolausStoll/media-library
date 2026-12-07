import fs from 'fs'
import { spawn } from 'child_process'

const OPTIONS_FILE = '/data/options.json'
let fileOptions = {}

if (fs.existsSync(OPTIONS_FILE)) {
  try {
    const raw = fs.readFileSync(OPTIONS_FILE, 'utf-8')
    fileOptions = JSON.parse(raw || '{}')
  } catch (error) {
    console.error('Failed to parse options.json:', error)
  }
}

const resolveSetting = (envName, fallback, keys = []) => {
  for (const key of keys) {
    if (fileOptions[key] != null) {
      return fileOptions[key]
    }
  }
  return process.env[envName] ?? fallback
}

const port = resolveSetting('PORT', '8099', ['port'])
const dbPath = resolveSetting('DB_PATH', '/data/backend.db', ['db_path', 'dbPath'])
const staticDir = resolveSetting('STATIC_DIR', '/app/public', ['static_dir', 'staticDir'])
const tmdbKey = resolveSetting('TMDB_API_KEY', '', ['TMDB_API_KEY', 'tmdb_api_key'])
const aiKey = resolveSetting('AI_API_KEY', '', ['AI_API_KEY', 'ai_api_key'])
const aiModel = resolveSetting('AI_MODEL', 'gpt-4o-mini', ['AI_MODEL', 'ai_model'])
const bookPrepWebSearchModel = resolveSetting('BOOK_PREP_WEB_SEARCH_MODEL', 'gpt-4o-mini', ['BOOK_PREP_WEB_SEARCH_MODEL', 'book_prep_web_search_model'])
const imageQuality = resolveSetting('IMAGE_QUALITY', '80', ['IMAGE_QUALITY', 'image_quality'])
const imageMaxDimension = resolveSetting('IMAGE_MAX_DIMENSION', '1200', ['IMAGE_MAX_DIMENSION', 'image_max_dimension'])
const imageQualityThumb = resolveSetting('IMAGE_QUALITY_THUMB', '80', ['IMAGE_QUALITY_THUMB', 'image_quality_thumb'])
const imageMaxDimensionThumb = resolveSetting('IMAGE_MAX_DIMENSION_THUMB', '600', ['IMAGE_MAX_DIMENSION_THUMB', 'image_max_dimension_thumb'])
const aiObservatoryUrl = resolveSetting('AI_OBSERVATORY_URL', '', ['AI_OBSERVATORY_URL', 'ai_observatory_url'])
const aiObservatoryApiKey = resolveSetting('AI_OBSERVATORY_API_KEY', '', ['AI_OBSERVATORY_API_KEY', 'ai_observatory_api_key'])

process.env.PORT = String(port)
process.env.DB_PATH = String(dbPath)
process.env.STATIC_DIR = String(staticDir)
process.env.TMDB_API_KEY = String(tmdbKey ?? '')
process.env.AI_API_KEY = String(aiKey ?? '')
process.env.AI_MODEL = String(aiModel ?? 'gpt-4o-mini')
process.env.BOOK_PREP_WEB_SEARCH_MODEL = String(bookPrepWebSearchModel ?? 'gpt-4o-mini')
process.env.IMAGE_QUALITY = String(imageQuality)
process.env.IMAGE_MAX_DIMENSION = String(imageMaxDimension)
process.env.IMAGE_QUALITY_THUMB = String(imageQualityThumb)
process.env.IMAGE_MAX_DIMENSION_THUMB = String(imageMaxDimensionThumb)
process.env.AI_OBSERVATORY_URL = String(aiObservatoryUrl ?? '')
process.env.AI_OBSERVATORY_API_KEY = String(aiObservatoryApiKey ?? '')

console.log(tmdbKey ? 'TMDB_API_KEY set' : 'TMDB_API_KEY not set')
console.log(aiKey ? 'AI_API_KEY set' : 'AI_API_KEY not set')
console.log(String(aiObservatoryUrl ?? '').trim() && String(aiObservatoryApiKey ?? '').trim()
  ? 'AI Observatory reporting enabled'
  : 'AI Observatory reporting disabled')

const backend = spawn('node', ['backend/src/index.js'], { stdio: 'inherit' })

backend.on('exit', code => {
  process.exit(code ?? 0)
})

backend.on('error', err => {
  console.error('Failed to start backend:', err)
  process.exit(1)
})
