// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-4.5 (AC7) — **la phrase de politesse à l'entrée admin, et le compte de ses portes.**
 *
 * ## Pourquoi une lecture statique du layout, alors que R7 dit « `/admin/*` hors doctrine »
 *
 * C'est une **exception assumée, et bornée à ce fichier**. R7 refuse d'engager le produit dans
 * un chantier responsive admin ; il ne demande pas qu'une ligne posée à cinq endroits puisse
 * en perdre quatre en silence — et c'est précisément le mode d'échec de F4 : `admin/layout.tsx`
 * a **cinq** points de retour, pas un, et **la porte qu'un téléphone franchit vraiment est
 * `/admin/login`**, servie par un retour nu que personne ne regarde. Une note posée au seul
 * retour final ne serait jamais vue par la personne à qui elle s'adresse.
 *
 * ⛔ L'exception ne crée **aucune** garde de la série G, et `/admin/**` reste `testIgnore`
 * côté Playwright.
 */
import React from 'react'
import fs from 'node:fs'
import path from 'node:path'
import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { stripComments } from '@/test/stripComments'
import { NoteOrdinateur } from '../NoteOrdinateur'

/** ⛔ VERBATIM. La reformuler, c'est changer ce que le produit promet à l'exploitant. */
const PHRASE = "L'administration se règle sur ordinateur."

describe('28-4.5 / AC7 — NoteOrdinateur', () => {
  it('rend la phrase VERBATIM', () => {
    render(<NoteOrdinateur />)
    expect(screen.getByText(PHRASE)).toBeTruthy()
  })

  it('est masquée au gabarit `large` (`lg:hidden`)', () => {
    const { container } = render(<NoteOrdinateur />)
    const racine = container.firstElementChild as HTMLElement
    expect(racine.className).toContain('lg:hidden')
  })

  it('⛔ n’emploie ni `md:`, ni `xl:`, ni `min-[Npx]:`, ni `matchMedia` (R1, R2)', () => {
    const source = stripComments(
      fs.readFileSync(path.resolve(__dirname, '..', 'NoteOrdinateur.tsx'), 'utf8'),
    )
    // R1 : trois gabarits, `sm:` et `lg:` seuls. R2 : rien de coûteux ni d'irréversible ne
    // monte ici, donc la réponse est CSS, pas un `matchMedia`.
    expect(source).not.toMatch(/\bmd:/)
    expect(source).not.toMatch(/\bxl:/)
    expect(source).not.toMatch(/min-\[\d+px\]:/)
    expect(source).not.toMatch(/matchMedia/)
  })

  it('⛔ reste un Server Component (aucun `use client`, aux DEUX formes de guillemets)', () => {
    const source = fs.readFileSync(path.resolve(__dirname, '..', 'NoteOrdinateur.tsx'), 'utf8')
    // ⛔ Le motif ancré sur l'apostrophe SIMPLE laissait passer `"use client"`, forme que Next
    // accepte et que produisent plusieurs formateurs : le composant basculait côté navigateur,
    // l'import `lucide-react` avec lui, et la garde qui existe pour l'empêcher restait VERTE.
    // Relevé en revue adverse le 2026-09-06.
    expect(source).not.toMatch(/['"]use client['"]/)
  })
})

describe('28-4.5 / AC7 — les CINQ portes de `admin/layout.tsx` la rendent', () => {
  const LAYOUT = stripComments(
    fs.readFileSync(
      path.resolve(__dirname, '..', '..', '..', 'app', 'admin', 'layout.tsx'),
      'utf8',
    ),
  )

  it('le layout importe le composant', () => {
    expect(LAYOUT).toMatch(
      /import \{ NoteOrdinateur \} from '@\/components\/admin\/NoteOrdinateur'/,
    )
  })

  it('⛔ il le rend EXACTEMENT 5 fois — les 4 retours nus PLUS la coquille complète', () => {
    // Les quatre retours nus : pas de session (`!session && !sandbox`), `/admin/login`,
    // bac à sable sur `change-password`, rotation de mot de passe à faire. Plus la coquille.
    // ⚠️ Le plus important des cinq est `/admin/login` : c'est la seule porte qu'un téléphone
    // franchit vraiment, et elle est servie par un retour nu.
    const occurrences = LAYOUT.match(/<NoteOrdinateur\s*\/>/g) ?? []
    expect(
      occurrences.length,
      `attendu 5 rendus de <NoteOrdinateur />, trouvé ${occurrences.length} — une porte a été perdue en silence (F4)`,
    ).toBe(5)
  })

  it('⛔ plus aucun retour NU ne subsiste, quelle que soit la MISE EN FORME', () => {
    // Sans cette assertion, un cinquième rendu ajouté au mauvais endroit ferait passer le
    // compte à 5 en laissant une porte muette : le compte seul ne dit pas OÙ.
    //
    // ⛔ Le motif d'origine exigeait `return`, `<>`, `{children}` et `</>` ADJACENTS SUR UNE
    // SEULE LIGNE. Une sixième porte écrite — ou simplement reformatée par Prettier dès que la
    // ligne s'allonge — sous la forme `return (\n  <>{children}</>\n)` n'était vue NI par ce
    // motif, NI par le compteur (elle n'ajoute aucun `<NoteOrdinateur />`) : les DEUX rideaux
    // tombaient ensemble sur la même mutation, c'est-à-dire exactement le mode d'échec F4 que
    // ce fichier existe pour fermer. Relevé en revue adverse le 2026-09-06.
    expect(LAYOUT).not.toMatch(/return\s*\(?\s*<>\s*\{children\}\s*<\/>/)
  })

  it('la coquille complète la rend AU-DESSUS des deux bandeaux', () => {
    // Elle annonce une limite d'usage ; la lire après un bandeau d'opérateur ou de bac à
    // sable en ferait une note de bas de page.
    const iNote = LAYOUT.indexOf('<NoteOrdinateur />', LAYOUT.indexOf('flex-1 flex flex-col'))
    const iOperator = LAYOUT.indexOf('<OperatorBanner />')
    expect(iNote).toBeGreaterThan(-1)
    expect(iOperator).toBeGreaterThan(-1)
    expect(iNote).toBeLessThan(iOperator)
  })
})

describe('28-4.5 / AC7 — anti-tautologie : le compteur mord sur un témoin', () => {
  it('un layout à QUATRE rendus est compté QUATRE, pas « différent de cinq »', () => {
    // ⛔ L'assertion d'origine était `.not.toBe(5)`, et elle était VACUOUSE : le jour où le
    // motif cesse de compter quoi que ce soit (une échappe cassée, un passage à
    // `<NoteOrdinateur/>` sans espace), `match()` rend `null`, `?? []` donne 0, et `0 !== 5`
    // reste VERT — le seul test qui prétend prouver que le compteur mord acceptait donc un
    // compteur qui ne compte rien, pendant que le compteur principal (`toBe(5)`) rougissait
    // pour une raison illisible. Relevé en revue adverse le 2026-09-06.
    const temoin = '<NoteOrdinateur />\n'.repeat(4)
    expect((temoin.match(/<NoteOrdinateur\s*\/>/g) ?? []).length).toBe(4)
  })

  it('un rendu CITÉ dans un commentaire ne compte pas (d’où `stripComments`)', () => {
    const temoin = stripComments('// on rendrait <NoteOrdinateur /> ici\nconst x = 1')
    expect((temoin.match(/<NoteOrdinateur\s*\/>/g) ?? []).length).toBe(0)
  })
})
