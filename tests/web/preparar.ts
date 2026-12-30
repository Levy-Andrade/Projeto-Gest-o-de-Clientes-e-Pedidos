import { cleanup } from '@testing-library/react'
import { webcrypto } from 'node:crypto'
import { afterEach, beforeEach, vi } from 'vitest'

// O jsdom não tem a criptografia do navegador nem a caixa de diálogo completa.
Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true })
if (!HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
}
Element.prototype.scrollIntoView = () => {}
window.scrollTo = () => {}
window.matchMedia = (consulta: string) => ({
  matches: consulta.includes('reduced-motion'), media: consulta, onchange: null,
  addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
})

beforeEach(() => localStorage.clear())
afterEach(() => { cleanup(); vi.restoreAllMocks() })
