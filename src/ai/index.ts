import { ruleBasedProvider } from './providers/ruleBased'
import type { AIProvider } from './types'

/**
 * Provider registry. To add an LLM-backed provider later, implement
 * `AIProvider` (e.g. providers/remote.ts calling your own backend proxy –
 * never ship API keys to the browser) and register it here.
 */
const providers = new Map<string, AIProvider>([[ruleBasedProvider.id, ruleBasedProvider]])
let activeId = ruleBasedProvider.id

export function registerProvider(p: AIProvider) {
  providers.set(p.id, p)
}

export function setActiveProvider(id: string) {
  if (providers.has(id)) activeId = id
}

export function getProvider(): AIProvider {
  return providers.get(activeId) ?? ruleBasedProvider
}

export function listProviders() {
  return [...providers.values()]
}

export * from './types'
export { buildLifeContext, loadLifeData, type LifeData } from './context'
