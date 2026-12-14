// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde de CONTRASTE des pastilles Liste Rouge de `<TaxonEspecesTable>` (bloc D2
 * « Espèces de ce taxon »).
 *
 * ⚠️ POURQUOI CETTE GARDE EXISTE — régression MUETTE constatée en production
 * (capture du 2026-08-06, `/taxon/classe/185961` et `/taxon/regne/183716`) :
 * la pastille peignait le TEXTE avec la couleur UICN elle-même sur un fond de la
 * même couleur à 9 % d'opacité (`${color}18`). Sur les catégories claires de la
 * palette officielle — VU `#F9E814`, NT `#CCE226`, LC `#60C659` — cela donnait un
 * ratio mesuré ≈ 1,1:1 / 1,3:1 / 2,1:1, très loin des 4,5:1 de WCAG 1.4.3. Rien
 * n'était rouge : le composant rendait, l'`aria-label` était juste, tous les tests
 * passaient, et le statut était illisible à l'écran.
 *
 * La cause n'était PAS le choix de palette : `IUCN_OFFICIAL` est une palette
 * d'**aplats** (fond), jamais une couleur de texte. La frontière documentée dans
 * `src/lib/iucnColors.ts` (`IUCN_OFFICIAL` vs `LR_DASHBOARD_RAMP`) reste donc
 * intacte — cette garde porte sur le MODE DE RENDU, pas sur la teinte.
 *
 * ⚠️ La garde mesure le couple RÉELLEMENT rendu, lu dans le DOM (`style` inline),
 * jamais une reconstruction depuis la constante : c'est exactement le mode d'échec
 * du commit `5aac1573` (« la garde certifiait du texte à 2,29:1 »). Un fond à alpha
 * est composité sur le fond de ligne effectif AVANT mesure — sans ce compositing,
 * on mesurerait `#F9E814` contre `#F9E814`, c'est-à-dire rien.
 *
 * ⚠️ AUCUNE exception nominative par catégorie (`if (code === 'DD') skip`) : une
 * garde à liste d'exceptions meurt à la première catégorie neutre ajoutée sans
 * mesure. Toute catégorie rendue est mesurée, au même seuil.
 */
import { describe, it, expect } from 'vitest'
import { render, within } from '@testing-library/react'
import { contrastRatio, compositeOver } from '@/utils/colors'
import { TaxonEspecesTable } from '../TaxonEspecesTable'
import type { TaxonEspeceItem } from '@/types/fiche-taxon'

/** Seuil WCAG 2.1 AA pour du texte de taille normale (1.4.3). */
const SEUIL_AA = 4.5

/**
 * Fond de ligne effectif de la table (les `<tr>` n'ont pas de fond propre : la
 * card `.modern-card` qui les héberge est claire). Mesurer contre autre chose
 * certifierait une couleur que personne ne voit.
 */
const FOND_LIGNE = '#ffffff'

/** Toutes les catégories susceptibles d'arriver dans `lrCode`, y compris NA/NE. */
const CODES = ['CR', 'EN', 'VU', 'NT', 'LC', 'DD', 'NA', 'NE'] as const

/** `rgb(249, 232, 20)` / `rgba(…, a)` → `{ hex, alpha }`. jsdom sérialise ainsi. */
function parseCssColor(css: string): { hex: string; alpha: number } | null {
  const m = css.match(/rgba?\(([^)]+)\)/)
  if (!m) return null
  const parts = m[1].split(',').map((s) => parseFloat(s.trim()))
  const [r, g, b] = parts
  const alpha = parts.length > 3 ? parts[3] : 1
  const hex = `#${[r, g, b].map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`
  return { hex, alpha }
}

function makeEspece(cd_ref: string, lrCode: string | null): TaxonEspeceItem {
  return {
    cd_ref,
    nb_obs: 100,
    nom_vern: `Vern ${cd_ref}`,
    nom_valide: `Sci ${cd_ref}`,
    group2_inpn: 'Oiseaux',
    lrCode,
    protege: false,
    znieff: false,
  }
}

/** Pastilles LR de la table desktop (les cartes mobile sont aussi dans le DOM). */
function pastilles(container: HTMLElement): HTMLElement[] {
  const table = container.querySelector('table') as HTMLElement
  return within(table).queryAllByLabelText(/^Liste rouge : /) as HTMLElement[]
}

describe('<TaxonEspecesTable> — pastille LR : contraste (WCAG 1.4.3)', () => {
  it.each(CODES)('« %s » : texte / fond ≥ 4,5:1, mesuré sur le rendu', (code) => {
    const { container } = render(
      <TaxonEspecesTable especes={[makeEspece('1', code)]} total={1} />
    )
    const [pastille] = pastilles(container)
    expect(pastille, `aucune pastille rendue pour ${code}`).toBeTruthy()

    const fond = parseCssColor(pastille.style.backgroundColor)
    const texte = parseCssColor(pastille.style.color)
    expect(fond, `${code} : pas de backgroundColor inline`).toBeTruthy()
    expect(texte, `${code} : pas de color inline`).toBeTruthy()

    // Fond à alpha (ex. `#F9E81418`) → couleur réellement à l'écran.
    const fondReel =
      fond!.alpha >= 1 ? fond!.hex : compositeOver(fond!.hex, FOND_LIGNE, fond!.alpha)
    const ratio = contrastRatio(texte!.hex, fondReel)

    expect(
      ratio,
      `${code} : ${texte!.hex} sur ${fondReel} = ${ratio.toFixed(2)}:1 (< ${SEUIL_AA}:1)`
    ).toBeGreaterThanOrEqual(SEUIL_AA)
  })

  it('porte toujours le code textuel (la couleur n’est jamais le seul canal)', () => {
    const { container } = render(
      <TaxonEspecesTable especes={[makeEspece('1', 'VU')]} total={1} />
    )
    expect(pastilles(container)[0].textContent).toBe('VU')
  })
})
