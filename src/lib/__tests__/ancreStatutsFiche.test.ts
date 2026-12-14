// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde d'ancre — story `backlog-statuts-s5` (AC3).
 *
 * ⚠️ **La divergence que ce fichier existe pour attraper est MUETTE.** Le producteur du lien
 * (`especeFicheHref` + `PiluleStatutCarte`) et sa cible (`BlocStatutsEspece`) désignent la même
 * section par un fragment d'URL. S'ils cessent de la nommer pareil, rien ne casse : le lien reste
 * valide, la fiche s'ouvre, l'utilisateur atterrit en haut de page et croit que la pilule ne fait
 * rien. Aucun test de rendu, aucun E2E (le serveur Playwright tourne sans DB) ne peut le voir.
 *
 * Deux assertions, deux portes :
 *  1. la CIBLE rend bien un `id` issu de la constante partagée, jamais d'un littéral recopié ;
 *  2. la SOURCE (la card) construit son href avec cette même constante.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it, expect } from 'vitest'
import { ANCRE_STATUTS_ESPECE, especeFicheHref } from '@/lib/ficheRoutes'
import { stripComments } from '@/test/stripComments'

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const lire = (rel: string): string => readFileSync(path.join(RACINE, rel), 'utf8')

const BLOC = 'components/fiche-taxon/sections/BlocStatutsEspece.tsx'
const CARD = 'components/especes/CardEspece.tsx'

describe('ANCRE_STATUTS_ESPECE — une constante, deux extrémités', () => {
  it('produit un fragment exploitable', () => {
    expect(ANCRE_STATUTS_ESPECE).toMatch(/^[a-z][a-z0-9-]*$/)
    expect(especeFicheHref(4117, '/especes', ANCRE_STATUTS_ESPECE)).toBe(
      `/espece/4117?from=%2Fespeces#${ANCRE_STATUTS_ESPECE}`
    )
  })

  it("le fragment est posé APRÈS le `?from=` (l'ordre imposé par la syntaxe d'URL)", () => {
    const href = especeFicheHref(4117, '/especes', ANCRE_STATUTS_ESPECE)
    expect(href.indexOf('#')).toBeGreaterThan(href.indexOf('?'))
    // Sans `?from=`, le fragment reste collé au chemin.
    expect(especeFicheHref(4117, null, ANCRE_STATUTS_ESPECE)).toBe(
      `/espece/4117#${ANCRE_STATUTS_ESPECE}`
    )
    // Sans ancre, l'URL est byte-identique à ce qu'elle était avant S5 (no-op strict).
    expect(especeFicheHref(4117, '/especes')).toBe('/espece/4117?from=%2Fespeces')
  })

  it('la CIBLE porte la constante, jamais un littéral recopié', () => {
    const src = lire(BLOC)
    expect(src).toContain('ANCRE_STATUTS_ESPECE')
    // ⚠️ **La forme s'est élargie le 2026-08-06** (`backlog-cadre-statuts-b`) : le même composant
    // est désormais monté sur DEUX surfaces, et l'`id` n'est posé que sur celle que la pilule
    // vise — d'où `id={styles.ancre ? ANCRE_STATUTS_ESPECE : undefined}`. Le motif accepte donc
    // une expression, mais exige toujours que la CONSTANTE y figure : c'est la seule moitié qui
    // porte la promesse « les deux extrémités bougent ensemble ». Un motif figé sur
    // `id={ANCRE_STATUTS_ESPECE}` nu aurait forcé, au premier variant, soit une réécriture du
    // code pour satisfaire le test, soit la désactivation du test.
    expect(src).toMatch(/id=\{[^}]*\bANCRE_STATUTS_ESPECE\b[^}]*\}/)
    // Un littéral égal à la constante compilerait, rendrait le même DOM aujourd'hui, et
    // divergerait au premier renommage — en silence.
    expect(src).not.toContain(`id="${ANCRE_STATUTS_ESPECE}"`)
    expect(src).not.toContain(`'${ANCRE_STATUTS_ESPECE}'`)
  })

  /**
   * ⛔ **L'ancre appartient à la FICHE, pas au cadre 2 de `/especes`** (story
   * `backlog-cadre-statuts-b`). La pilule des cards pointe vers `/espece/{cd_ref}#statuts-espece`
   * — une AUTRE page. Poser l'`id` sur `/especes` y déposerait un identifiant que rien ne vise,
   * et surtout laisserait le latch de saut capturer un hash homonyme : l'arbre du vivant se
   * re-scrollerait tout seul sur un bloc que le visiteur n'a pas demandé, pendant que le cadre
   * (AC-B6) essaie, lui, de le ramener en haut. Deux mécanismes qui se disputent le scroll, sans
   * la moindre erreur en console.
   */
  it('l’ancre et son saut sont GATÉS par la surface — jamais posés dans le cadre 2', () => {
    const src = stripComments(lire(BLOC))
    // La table de variant décide, pas un `variant === 'cadre'` semé au fil du JSX.
    expect(src).toMatch(/ancre:\s*true/)
    expect(src).toMatch(/ancre:\s*false/)
    expect(src).toMatch(/id=\{styles\.ancre\s*\?/)
    // ⛔ **Ce qui est porteur, c'est que la garde de surface PRÉCÈDE L'ARMEMENT du latch** —
    // pas qu'elle précède sa *lecture*. Correctif de revue adverse (2026-08-06) : la version
    // d'origine justifiait l'ordre par un « brûlage » de l'unique tentative du variant `'fiche'`
    // si les deux surfaces coexistaient dans un même arbre React. `sautFait` est un `useRef`,
    // donc une instance PAR composant monté : deux surfaces ont deux latches, et l'ordre des
    // deux `return` est fonctionnellement indifférent. Figer par test une contrainte
    // d'implémentation arbitraire coûte un rouge à la première réorganisation légitime, sans
    // rien protéger. On assert donc la seule chose qui protège quelque chose.
    const posGardeAncre = src.indexOf('if (!styles.ancre) return')
    const posArmement = src.indexOf('sautFait.current = true')
    expect(posGardeAncre).toBeGreaterThan(-1)
    expect(posArmement).toBeGreaterThan(posGardeAncre)
  })

  it('la SOURCE construit son href avec la constante et le helper de route', () => {
    const src = lire(CARD)
    expect(src).toContain('ANCRE_STATUTS_ESPECE')
    // Story `backlog-filtres-especes-11-heritage-fiche` : l’ancre peut être suivie de l’héritage.
    expect(src).toMatch(/especeFicheHref\([^)]*ANCRE_STATUTS_ESPECE\s*[,)]/)
    // ⛔ Jamais de concaténation à la main : c'est la règle de route du projet (10-6, AC1/AC2).
    // ⚠️ Le découpage de commentaires est le module PARTAGÉ de `src/test/` : le JSDoc de la card
    // cite `/espece/[cd_ref]` en prose, et un scan naïf tirerait sur la documentation au lieu du
    // code (le défaut mesuré sur les gardes d'INV-003 et INV-007 le 2026-08-05).
    expect(stripComments(src)).not.toMatch(/['"`]\/espece\//)
  })

  it('la cible honore le fragment elle-même — le navigateur ne le fera pas', () => {
    // La fiche est chargée en `dynamic({ ssr: false })` : quand le navigateur lit le hash, ce
    // bloc n'est pas encore monté, et le saut natif est un no-op SILENCIEUX. Le bloc doit donc
    // se scroller lui-même, une seule fois, et seulement si le fragment le désigne.
    //
    // ⚠️ **`stripComments` ici aussi.** Le fichier cible porte, DANS l'effet, un commentaire qui
    // cite `scrollIntoView` en prose (« absent de jsdom ⇒ appel optionnel ») : sans découpage,
    // supprimer le corps de l'effet en gardant sa documentation — le refactor le plus banal qui
    // soit — laissait cette assertion VERTE. La leçon avait été appliquée à l'autre extrémité de
    // ce même fichier (le scan de la card) et pas à celle-ci. Relevé en revue adverse.
    const src = stripComments(lire(BLOC))
    expect(src).toContain('window.location.hash')
    expect(src).toContain('scrollIntoView')
    // Un latch, pas une dépendance d'effet : sinon chaque re-rendu (changement de filtre de la
    // fiche) volerait son repère au lecteur.
    expect(src).toMatch(/sautFait\.current/)
    // ⛔ **Le latch se pose APRÈS avoir vu la cible.** L'effet tourne aussi sur les rendus où le
    // composant sort en `return null` (les hooks passent d'abord) : armer le latch avant de tenir
    // le `ref` brûlait l'unique tentative à vide, et la fiche s'ouvrait en haut — le no-op même
    // que ce mécanisme supprime. Le scan est grossier mais mord sur l'ordre, qui est tout l'enjeu.
    const posLatch = src.indexOf('sautFait.current = true')
    const posGarde = src.indexOf('if (!cible) return')
    expect(posGarde).toBeGreaterThan(-1)
    expect(posLatch).toBeGreaterThan(posGarde)
    // ⛔ **Pas de `usePrefersReducedMotion` sur ce chemin.** Ce hook rend `false` au premier rendu
    // et ne lit `matchMedia` que dans son propre effet ; or ce saut n'a lieu QU'UNE fois, et c'est
    // cette première fois. La branche « animation réduite » était donc inatteignable, et
    // `behavior: 'smooth'` l'emporte sur le `scroll-behavior: auto !important` de `globals.css`.
    expect(src).not.toContain('usePrefersReducedMotion')
    expect(src).toContain('prefers-reduced-motion: reduce')
  })
})
