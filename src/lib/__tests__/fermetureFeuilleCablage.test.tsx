// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * GARDE DE CÂBLAGE : une feuille se ferme par `useFermetureFeuille`, jamais par un écouteur Escape
 * qui écoute seul quand `CloseWatcher` existe (story backlog-smartphone-15, D2, AC6).
 *
 * Le défaut qu'elle empêche ne fait rougir aucun autre test : jsdom n'a pas `CloseWatcher`, et
 * tous les tests des feuilles passent par la branche de repli. Deux oublis, deux pannes muettes :
 * - une feuille qui n'appelle pas le crochet : sur Android, le retour quitte la page au lieu de
 *   fermer la feuille (ou, sur `/especes`, dépile une vue de l'arbre sous le tiroir resté ouvert) ;
 * - un écouteur Escape qui écoute encore quand l'API existe : une frappe ferme DEUX niveaux
 *   (l'écouteur dépile l'écran, puis le watcher ferme la feuille ; mesuré par la spike, F2).
 *
 * - **R1** : chaque fichier de l'inventaire appelle `useFermetureFeuille(`.
 * - **R2** : dans ces fichiers, chaque `addEventListener('keydown'` est conditionné à
 *   `closeWatcherDisponible()` dans le même effet, ou porte la valve
 *   `fermeture-feuille-exempt: <raison>` dans cet effet.
 * - **R3** : tout fichier qui rend `EnteteFeuille` ou `BoutonFermerFeuille` (les feuilles, D7 de
 *   backlog-smartphone-2) est dans l'inventaire, ou porte la valve. La liste des porteurs est
 *   AUTO-DÉCOUVERTE : une feuille neuve entre dans la garde sans que personne ne pense à l'y inscrire.
 * - **R4** : le crochet n'écrit rien dans `window.history` (F5, AC5).
 *
 * ## Feuilles ouvertes sans geste (AC7)
 *
 * Une seule à l'inventaire : **Partager sur la fiche territoire**, ouverte au chargement par
 * `?action=pdf|synthese|donnees` (`TerritoirePageClient.tsx`). Son watcher naît sans activation.
 * Il est seul sur la pile à ce moment-là, donc il forme son propre groupe : le premier retour ferme
 * Partager, et un niveau 2 ouvert ensuite par un tap a sa propre activation. Pas de contournement
 * (F3). Toutes les autres feuilles s'ouvrent par un tap.
 */
import React, { useState } from 'react'
import { readdirSync, readFileSync, statSync } from 'fs'
import path from 'path'
import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { stripComments } from '@/test/stripComments'
import { installerFauxCloseWatcher, type FauxCloseWatcher } from '@/test/fauxCloseWatcher'
import FilterSheet from '@/components/filters/FilterSheet'
import { EcranSuivant } from '@/components/filters/FeuilleEcranSuivant'

const SRC = path.resolve(__dirname, '../..')

/** ⚠️ `[ \t]` et pas `\s` : la raison est sur la MÊME ligne, jamais le premier mot de la suivante. */
const VALVE = /fermeture-feuille-exempt[ \t]*:[ \t]*\S+/

/** Les feuilles du tableau de la story, et les écrans de choix (`EcranSuivant`). */
const INVENTAIRE = [
  // Story backlog-bandeau-7 (D7-1) : `app/HomePageClient.tsx` a quitté l'inventaire. Son menu
  // étroit est le dialogue du menu de la page (`DialogueMenu`, dans `MenuPage.tsx`, inscrit plus
  // bas), qui porte `useFermetureFeuille` pour lui. Le tiroir de `/especes` y passe aussi ;
  // `EspecesPageClient.tsx` reste inscrit pour sa feuille « À propos ».
  'app/especes/EspecesPageClient.tsx',
  'components/Sidebar.tsx',
  'components/filters/FilterSheet.tsx',
  'components/filters/FeuilleEcranSuivant.tsx',
  'components/navigation/SectionTOC.tsx',
  // Story backlog-bandeau-3 : le menu plein écran des pages de détail, sous 1024 px.
  'components/navigation/MenuPage.tsx',
  'components/export/ShareExportModal.tsx',
  'components/export/ChartFullscreenDialog.tsx',
  'components/visu/StatCalqueHote.tsx',
  'components/dashboards/representations/RepresentationSwitch.tsx',
]

function fichiersTsx(racine: string): string[] {
  const sortie: string[] = []
  for (const nom of readdirSync(racine)) {
    if (nom === '__tests__' || nom === 'node_modules') continue
    const chemin = path.join(racine, nom)
    if (statSync(chemin).isDirectory()) sortie.push(...fichiersTsx(chemin))
    else if (/\.tsx$/.test(nom)) sortie.push(chemin)
  }
  return sortie
}

/**
 * R2 : les écouteurs `keydown` non conditionnés. Pour chacun, le segment qui va du `useEffect(`
 * qui le précède jusqu'à lui doit contenir `closeWatcherDisponible()` (code sans commentaires)
 * ou la valve (source brute).
 */
export function ecouteursNonConditionnes(source: string): string[] {
  const coupables: string[] = []
  for (const m of source.matchAll(/addEventListener\(\s*['"]keydown['"]/g)) {
    const fin = m.index!
    const debut = source.lastIndexOf('useEffect(', fin)
    const segment = source.slice(debut === -1 ? 0 : debut, fin)
    if (VALVE.test(segment)) continue
    if (/closeWatcherDisponible\(\)/.test(stripComments(segment))) continue
    const ligne = source.slice(0, fin).split('\n').length
    coupables.push(`ligne ${ligne}`)
  }
  return coupables
}

describe('backlog-smartphone-15 · une feuille se ferme par useFermetureFeuille', () => {
  const lire = (rel: string) => readFileSync(path.join(SRC, rel), 'utf8')

  it.each(INVENTAIRE)('R1 · %s appelle useFermetureFeuille', (rel) => {
    expect(stripComments(lire(rel))).toMatch(/\buseFermetureFeuille\(/)
  })

  it.each(INVENTAIRE)('R2 · %s : aucun écouteur keydown qui écoute quand CloseWatcher existe', (rel) => {
    expect(ecouteursNonConditionnes(lire(rel))).toEqual([])
  })

  it('R2 · la détection voit un écouteur non conditionné (sinon la garde ne garde rien)', () => {
    const fautif = `useEffect(() => {\n  document.addEventListener('keydown', f)\n}, [])`
    const conditionne = `useEffect(() => {\n  if (closeWatcherDisponible()) return\n  document.addEventListener('keydown', f)\n}, [])`
    const commente = `useEffect(() => {\n  // closeWatcherDisponible()\n  document.addEventListener('keydown', f)\n}, [])`
    expect(ecouteursNonConditionnes(fautif)).toHaveLength(1)
    expect(ecouteursNonConditionnes(conditionne)).toEqual([])
    expect(ecouteursNonConditionnes(commente)).toHaveLength(1)
  })

  it('R3 · tout porteur d’EnteteFeuille est à l’inventaire, ou porte la valve', () => {
    const porteurs = fichiersTsx(SRC)
      .map((f) => ({ rel: path.relative(SRC, f), source: readFileSync(f, 'utf8') }))
      .filter((f) => f.rel !== 'components/ui/EnteteFeuille.tsx')
      .filter((f) => /<(EnteteFeuille|BoutonFermerFeuille)\b/.test(stripComments(f.source)))
    expect(porteurs.length, 'la découverte ne trouve plus les feuilles').toBeGreaterThanOrEqual(6)
    const orphelins = porteurs.filter((p) => !INVENTAIRE.includes(p.rel) && !VALVE.test(p.source)).map((p) => p.rel)
    expect(orphelins).toEqual([])
  })

  it('R4 · le crochet n’écrit rien dans l’historique', () => {
    expect(stripComments(lire('hooks/useFermetureFeuille.ts'))).not.toMatch(/history\.|pushState|replaceState/)
  })
})

describe('backlog-smartphone-15 · une frappe = un niveau (AC2), faux CloseWatcher installé', () => {
  let faux: FauxCloseWatcher | null = null
  afterEach(() => {
    faux?.desinstaller()
    faux = null
  })

  function FeuilleADeuxNiveaux({ onClose }: { onClose: () => void }) {
    const [ecran, setEcran] = useState(false)
    return (
      <FilterSheet id="feuille-test" onClose={onClose}>
        <button onClick={() => setEcran(true)}>Ouvrir le choix</button>
        {ecran && (
          <EcranSuivant titre="Classe" onRetour={() => setEcran(false)} testId="ecran-test">
            <p>choix</p>
          </EcranSuivant>
        )}
      </FilterSheet>
    )
  }

  it('écran de choix ouvert : Escape le ferme et laisse la feuille ; la frappe suivante ferme la feuille', () => {
    faux = installerFauxCloseWatcher()
    const onClose = vi.fn()
    render(<FeuilleADeuxNiveaux onClose={onClose} />)
    act(() => screen.getByText('Ouvrir le choix').click())
    expect(screen.getByTestId('ecran-test')).toBeTruthy()
    expect(faux.vivants).toHaveLength(2)

    act(() => faux!.frapperEscape())
    expect(screen.queryByTestId('ecran-test')).toBeNull()
    expect(onClose).not.toHaveBeenCalled()

    act(() => faux!.frapperEscape())
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('le retour d’Android ferme le niveau du dessus, lui seul', () => {
    faux = installerFauxCloseWatcher()
    const onClose = vi.fn()
    render(<FeuilleADeuxNiveaux onClose={onClose} />)
    act(() => screen.getByText('Ouvrir le choix').click())

    act(() => faux!.demanderFermeture())
    expect(screen.queryByTestId('ecran-test')).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('un contrôle qui annule son keydown garde la feuille ouverte (D5)', () => {
    faux = installerFauxCloseWatcher()
    const onClose = vi.fn()
    render(
      <FilterSheet id="feuille-test" onClose={onClose}>
        <input aria-label="liste" onKeyDown={(e) => { if (e.key === 'Escape') e.preventDefault() }} />
      </FilterSheet>,
    )
    act(() => faux!.frapperEscape(screen.getByLabelText('liste')))
    expect(onClose).not.toHaveBeenCalled()
  })
})
