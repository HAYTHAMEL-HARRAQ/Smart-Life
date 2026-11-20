/**
 * SMARTLIFE API Service
 *
 * This module handles all AI communication and scene generation.
 * Connects to the FastAPI backend at http://localhost:8000
 *
 * Endpoints:
 * - POST /api/chat: Send chat message and get AI response
 * - POST /api/generate-scene: Generate 3D scene from dream description
 * - GET /api/scene-plan: Get the latest scene plan
 * - GET /api/asset-catalogue: Get the asset catalogue
 */

const API_BASE = 'http://127.0.0.1:8000';

/**
 * Send a message to the AI and receive a response.
 *
 * @param {string} message - The user's message text
 * @param {Array<{role: string, content: string}>} history - Previous messages
 * @param {Object} worldSettings - Current world configuration
 * @returns {Promise<string>} The AI's response text
 */
export async function sendMessage(message, history = [], worldSettings = {}) {
  try {
    const response = await fetch(`${API_BASE}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message,
        history,
        world_settings: worldSettings,
      }),
    });

    if (!response.ok) {
      throw new Error(`API error: ${response.status}`);
    }

    const data = await response.json();
    return data.response;
  } catch (error) {
    console.error('Failed to send message to API:', error);
    // Fallback to demo responses if API is unavailable
    return getFallbackResponse(message);
  }
}

/**
 * Generate a 3D scene from a dream description.
 *
 * @param {string} description - The dream/world description
 * @param {string} worldName - Optional world name
 * @param {{style?: 'standard'|'surreal'|'faithful'|'layout', seed?: number}} options - Scene variation controls
 * @returns {Promise<{scene_plan: object, extracted_objects: object}>}
 */
export async function generateScene(description, worldName = 'Generated World', options = {}) {
  try {
    const response = await fetch(`${API_BASE}/api/generate-scene`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        description,
        world_name: worldName,
        style: options.style || 'standard',
        seed: options.seed,
      }),
    });

    if (!response.ok) {
      throw new Error(`API error: ${response.status}`);
    }

    const data = await response.json();
    return data;
  } catch (error) {
    console.error('Failed to generate scene:', error);
    throw error;
  }
}

/**
 * Get the latest scene plan.
 *
 * @returns {Promise<object>} The scene plan
 */
export async function getScenePlan() {
  try {
    const response = await fetch(`${API_BASE}/api/scene-plan`);

    if (!response.ok) {
      throw new Error(`API error: ${response.status}`);
    }

    const data = await response.json();
    return data.scene_plan;
  } catch (error) {
    console.error('Failed to get scene plan:', error);
    throw error;
  }
}

/**
 * Get the asset catalogue.
 *
 * @returns {Promise<object>} The asset catalogue
 */
export async function getAssetCatalogue() {
  try {
    const response = await fetch(`${API_BASE}/api/asset-catalogue`);

    if (!response.ok) {
      throw new Error(`API error: ${response.status}`);
    }
    const data = await response.json();
    return data.catalogue;
  } catch (error) {
    console.error('Failed to get asset catalogue:', error);
    throw error;
  }
}

export async function getDreamVideoStatus() {
  const response = await fetch(`${API_BASE}/api/dream-video/status`);
  if (!response.ok) {
    throw new Error(`API error: ${response.status}`);
  }
  return response.json();
}

export async function generateDreamVideo(prompt, options = {}) {
  const response = await fetch(`${API_BASE}/api/dream-video`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt,
      size: options.size || '1280*704',
      seed: options.seed ?? -1,
    }),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.detail || `API error: ${response.status}`);
  }
  return data;
}

/**
 * Build a system prompt from world settings.
 * Used when connecting to Qwen directly.
 */
export function buildSystemPrompt(worldSettings) {
  return `You are SMARTLIFE, an AI world-builder. Help users craft rich, immersive imagined worlds.
World name: ${worldSettings.name || 'Unnamed World'}
Environment: ${worldSettings.environment || 'unspecified'}
Mood: ${worldSettings.mood || 'unspecified'}
Be vivid, poetic, and descriptive. Respond with depth and imagination.`;
}

// Fallback demo responses for when API is unavailable
const DEMO_RESPONSES = [
  "I can envision your world taking shape... A realm where ancient forests merge with crystalline spires reaching into a violet sky. The air carries the scent of starlight and old magic.",
  "Fascinating concept. I picture towering obsidian cliffs overlooking a sea of liquid silver, where bioluminescent creatures drift like living lanterns through the eternal twilight.",
  "Your world feels alive already. Imagine sprawling neon cityscapes suspended between floating islands, connected by bridges of light — a civilization that never sleeps, pulsing with quantum energy.",
  "I see emerald valleys untouched by time, where colossal trees house entire civilizations in their canopies. The wind whispers in frequencies only those attuned to nature can understand.",
  "A remarkable vision. This world breathes with ancient machinery — gears the size of mountains turning beneath a brass-colored sky, powering a civilization built on dreams made tangible.",
  "The atmosphere you describe suggests dual suns casting twin shadows, where day never fully yields to night. The landscape shimmers with heat mirages that sometimes show glimpses of parallel worlds.",
];

let demoIndex = 0;

function getFallbackResponse(message) {
  const lower = (message || '').toLowerCase();
  if (lower.includes('bedroom') || lower.includes('cozy') || lower.includes('sunset')) {
    return "A cozy sanctuary at sunset... Warm amber light streams through the window, casting long golden shadows across rich wooden floorboards. The double bed is layered with soft linen, beside handcrafted nightstands glowing with warm lamplight. A tall bookshelf and mahogany wardrobe anchor the room with quiet warmth. I've generated a 3D scene for you — switch to the 3D World Workspace to view it!";
  }

  const response = DEMO_RESPONSES[demoIndex % DEMO_RESPONSES.length];
  demoIndex++;
  return response;
}
