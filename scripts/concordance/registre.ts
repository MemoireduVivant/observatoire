// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le registre EST le répertoire `paires/` (AC14) : ajouter une paire, c'est ajouter un fichier.
 * Aucune liste centrale à maintenir, donc aucune liste à oublier de maintenir.
 */
import fs from 'fs'
import path from 'path'
import { pathToFileURL } from 'url'
import { validerPaire, type Paire } from './types'

export const REPERTOIRE_PAIRES = path.join(__dirname, 'paires')

/** Les fichiers de paire parmi les entrées d'un répertoire, dans un ordre stable. */
export function fichiersDePaires(noms: readonly string[]): string[] {
  return noms
    .filter((n) => /\.ts$/.test(n) && !/\.(test|spec|d)\.ts$/.test(n))
    .sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }))
}

/**
 * Charge et valide toutes les paires. Une paire invalide ou un identifiant en double arrêtent
 * le lanceur AU DÉMARRAGE, avec un message qui nomme la règle : jamais une paire ignorée.
 */
export async function chargerRegistre(dir: string = REPERTOIRE_PAIRES): Promise<Paire[]> {
  const paires: Paire[] = []
  const ids = new Map<string, string>()
  for (const nom of fichiersDePaires(fs.readdirSync(dir))) {
    const mod = (await import(pathToFileURL(path.join(dir, nom)).href)) as { default?: Paire }
    const p = mod.default
    if (!p) throw new Error(`paires/${nom} : aucun export par défaut (attendu : une Paire)`)
    validerPaire(p)
    const deja = ids.get(p.id)
    if (deja) throw new Error(`identifiant de paire en double « ${p.id} » : ${deja} et ${nom}`)
    ids.set(p.id, nom)
    paires.push(p)
  }
  // Un registre vide rendrait « tout vert » sur zéro paire, code 0 : un arrêt, pas un verdict.
  if (paires.length === 0) throw new Error(`registre vide : aucune paire dans ${dir}`)
  return paires
}
