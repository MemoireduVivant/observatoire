// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

export function normalizeToSlug(name: string): string {
  return name
    .replace(/œ/g, 'oe').replace(/æ/g, 'ae') // ligatures françaises sans décomposition NFD
    .normalize('NFD')                          // décompose les accents
    .replace(/[\u0300-\u036f]/g, '')           // supprime les diacritiques
    .toLowerCase()
    .replace(/[\u2013\u2014]/g, '-')           // en-dash et em-dash → tiret
    .replace(/['\u2018\u2019]/g, '-')          // apostrophe droit + typographiques → tiret
    .replace(/[^a-z0-9\s-]/g, '')             // supprime les non-alphanum (sauf espaces et tirets)
    .trim()
    .replace(/[\s-]+/g, '-')                  // espaces et tirets multiples → tiret unique
    .replace(/^-+|-+$/g, '')                  // trim des tirets en début/fin
}
