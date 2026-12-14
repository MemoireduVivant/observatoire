// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Lecture des colonnes déclarées par `fixture/schema_min.sql` (story `backlog-sensibilite-2`).
 *
 * Partagé par le contrôle de dérive (`derive_schema_min.ts`, AC6) et par son test. Découpeur
 * volontairement simple : il lit le `schema_min.sql` de ce dépôt, écrit à une colonne par ligne,
 * pas du SQL arbitraire. Le schéma `fixture` (hors GeoNature) est ignoré.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'

export const FICHIER_SCHEMA_MIN = path.resolve(__dirname, 'fixture', 'schema_min.sql')

export interface ColonneDeclaree {
  schema: string
  table: string
  colonne: string
  type: string
}

const MOTS_FIN_DE_TYPE = /\s+(NOT\s+NULL|NULL|PRIMARY\s+KEY|REFERENCES|CHECK|DEFAULT|UNIQUE)\b.*$/i

/** Forme comparable d'un type : minuscules, espaces retirés autour des parenthèses et virgules. */
export function normaliserType(type: string): string {
  return type
    .trim()
    .toLowerCase()
    .replace(/\s*([(),])\s*/g, '$1')
    .replace(/\s+/g, ' ')
}

export function lireSchemaMin(sql = readFileSync(FICHIER_SCHEMA_MIN, 'utf8')): ColonneDeclaree[] {
  const sansCommentaires = sql.replace(/--[^\n]*/g, '')
  const colonnes: ColonneDeclaree[] = []
  for (const bloc of sansCommentaires.matchAll(/CREATE TABLE (\w+)\.(\w+) \(\n([\s\S]*?)\n\);/g)) {
    const [, schema, table, corps] = bloc
    if (schema === 'fixture') continue
    for (const brute of corps.split('\n')) {
      const ligne = brute.trim().replace(/,$/, '')
      if (!ligne || /^(PRIMARY KEY|CONSTRAINT|UNIQUE|CHECK)\b/i.test(ligne)) continue
      const m = ligne.match(/^("?)(\w+)\1\s+(.+)$/)
      if (!m) continue
      colonnes.push({ schema, table, colonne: m[2], type: normaliserType(m[3].replace(MOTS_FIN_DE_TYPE, '')) })
    }
  }
  return colonnes
}
