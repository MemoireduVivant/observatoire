// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import fs from 'fs'
import path from 'path'

// Cache module-level : évite un readFileSync par requête Satori (fix DoS / perf).
// Sur Netlify chaque instance serverless a son propre cache ; le gain est
// perceptible sur les rafales servies par une même instance.
const fontCache = new Map<string, Buffer>()

/**
 * Charge un fichier de police depuis `public/fonts/` et le met en cache module-level.
 * Appels suivants avec le même nom de fichier → retour immédiat depuis le cache.
 *
 * @param filename — nom de fichier dans `public/fonts/` (ex. `Inter-Regular.ttf`).
 *                   Satori ne supporte pas woff2 (compression Brotli), utiliser TTF/WOFF.
 * @throws si le fichier n'existe pas ou n'est pas lisible
 */
export function loadFont(filename: string): Buffer {
  const cached = fontCache.get(filename)
  if (cached) return cached
  const buf = fs.readFileSync(path.join(process.cwd(), 'public/fonts', filename))
  fontCache.set(filename, buf)
  return buf
}

/**
 * Reset du cache — usage exclusif en test.
 */
export function __resetFontCacheForTests(): void {
  fontCache.clear()
}
