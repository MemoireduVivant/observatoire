// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * LE FLUX D'UNE FICHE EN MODE « TITRES DANS LA PAGE » (story
 * `backlog-sommaire-13a-titres-dans-la-page-rendu`, AC9, AC11, AC14, AC15) : un seul composant de
 * groupes, partagé par les deux explorables (espèce et taxon supra).
 *
 * Pour chaque groupe du noyau (`useGroupesAffichesFiche`, éditoriaux compris, ordre `'admin'`), il
 * rend l'en-tête partagé avec le territoire (`GroupePage` : titre, pilules, « Tout effacer ») puis
 * UNE grille (`GrilleGroupeFiche`, le rendu même du binding) :
 *
 * - les clés de grille sont rendues par le binding, au travers du contexte `RenduStatFiche` : le
 *   binding reste monté une fois par fiche (R13-6), jamais une fois par groupe ;
 * - les blocs hors grille (éditoriaux, `fiche.especes`) sont rendus par l'explorable
 *   (`rendreHorsGrille`), en pleine largeur, à leur rang du layout, avec leurs conditions actuelles.
 *
 * Cas vides (story `backlog-sommaire-13b`, AC2 à AC5, AC8) : `etatVideDuGroupe`, la même règle que
 * le territoire. Les sections indisponibles sur cette fiche (story 7) sont déjà retirées par le noyau,
 * avec leurs graphiques ; le cas 3 se lit sur `statsOrder` (ce que le visiteur a allumé), jamais sur
 * ce que la grille rend.
 *
 * Binding inerte (contexte `null` : données limitées, filtre sans observation, stats absentes ;
 * story 13b, AC10) : rien n'est pilotable, aucune pilule. Une section dont aucun bloc n'est rendu par
 * l'explorable (tout analytique) n'est pas rendue ; une section qui a un éditorial ou `fiche.especes`
 * garde son titre et ces blocs. Le repli de l'explorable (`repli`) passe UNE fois, à la place de la
 * première section qui contient une clé analytique (avant le premier groupe s'il n'y en a aucune).
 *
 * Clés React : l'`id` du groupe, puis la clé de stat. Afficher ou masquer dans un groupe ne remonte
 * rien ailleurs (AC18).
 */

import React, { useMemo } from 'react'
import { useFicheStore } from '@/store/FicheStoreProvider'
import { useRenduStatFiche } from '@/contexts/RenduStatFicheContext'
import { useGroupesAffichesFiche } from '@/hooks/useGroupesAffichesFiche'
import { AUCUNE_CLE_ECARTEE, type AffichageFiche } from '@/hooks/groupesAffiches'
import { CLES_HORS_GRILLE, pilulesDuGroupe, type LargeurRendue } from '@/lib/charts/composerAffichage'
import { etatVideDuGroupe, type EtatVideGroupe } from '@/lib/charts/etatVideGroupe'
import { libellesDesGroupes } from '@/lib/charts/libellesGroupes'
import { ficheVisuLabel } from '@/lib/fiches/registry'
import { GroupePage, LignesAccordeon } from '@/components/navigation/EnTeteSection'
import type { AccordeonPage } from '@/hooks/useAccordeonSections'
import { GrilleGroupeFiche } from './FicheCrossFilterBindingBase'

export interface GroupesFichePageProps {
  /** L'affichage de la fiche, construit une fois par le Content (story 11b). */
  affichage: AffichageFiche
  /** Les éditoriaux rendables du flux, dans l'ordre admin : d'identité stable. */
  editoriaux: readonly string[]
  /**
   * Les clés que le visiteur peut piloter, celles qui ont une pilule : `clesPilotablesDuContexte`
   * moins les écartées, vide quand la grille n'est pas rendue (même source que le sommaire).
   */
  pilotables: ReadonlySet<string>
  /** Ce que la fiche montre en ce moment (`clesAffichees`) : l'état enfoncé des pilules. */
  allumees: ReadonlySet<string>
  /** Le rendu d'un bloc hors grille par l'explorable (éditorial, `fiche.especes`). */
  rendreHorsGrille: (key: string) => React.ReactNode
  /** Le repli de la grille (`FicheEtatVideFiltres`, `DonneesLimitees`), rendu à la place de la première section analytique (AC10 de la 13b). */
  repli?: React.ReactNode
  /**
   * Story `backlog-bandeau-4` : l'accordéon des sections de la fiche (disposition `lateral`), calculé
   * une fois par l'explorable. Actif : une section jamais ouverte n'est pas montée, une section
   * fermée est `hidden`. Absent ou inactif : rendu inchangé.
   */
  accordeon?: AccordeonPage
  /** « Retirer les filtres » de l'état vide d'une section ouverte (règle 5). */
  onRetirerFiltres?: () => void
}

/** La classe de colonnes d'une clé dans son groupe : l'étape 5 du noyau, jamais recalculée ici. */
function colSpanDe(largeur: LargeurRendue | undefined): string {
  return largeur === 'half' ? 'col-span-1' : 'col-span-1 lg:col-span-2'
}

export default function GroupesFichePage({ affichage, editoriaux, pilotables, allumees, rendreHorsGrille, repli, accordeon, onRetirerFiltres }: GroupesFichePageProps) {
  const rendu = useRenduStatFiche()
  const { groupes, pilulesDansLaPage } = useGroupesAffichesFiche(
    affichage.monde,
    affichage.contexte,
    affichage.rang,
    affichage.rendables,
    editoriaux,
    rendu?.ecartees ?? AUCUNE_CLE_ECARTEE,
  )
  const statsOrder = useFicheStore((s) => s.statsOrder)
  const toggleStat = useFicheStore((s) => s.toggleStat)
  const masquerStats = useFicheStore((s) => s.masquerStats)
  // AC12 : les libellés se calculent sur les groupes affichés (après le filtre de disponibilité).
  const libelles = useMemo(() => libellesDesGroupes(groupes), [groupes])
  const horsGrille = useMemo<ReadonlySet<string>>(() => new Set([...editoriaux, ...CLES_HORS_GRILLE]), [editoriaux])
  const editoriauxSet = useMemo<ReadonlySet<string>>(() => new Set(editoriaux), [editoriaux])
  const allumeesStore = useMemo<ReadonlySet<string>>(() => new Set(statsOrder), [statsOrder])
  const sectionDe = affichage.dispositif.sectionDe

  // AC10 : la place du repli, le premier groupe qui contient une clé analytique (rendue par le
  // binding, jamais par l'explorable) ; 0 s'il n'y en a aucune.
  const rangRepli = useMemo(() => {
    const i = groupes.findIndex((g) => g.membres.some((k) => affichage.rendables.has(k) && !horsGrille.has(k)))
    return i === -1 ? 0 : i
  }, [groupes, affichage.rendables, horsGrille])

  return (
    <>
      {accordeon?.actif && <LignesAccordeon changement={accordeon.ligneChangement} impression={accordeon.ligneImpression} />}
      {groupes.length === 0 && repli}
      {/* Une liste PLATE d'éléments à clé (repli, puis `id` de groupe) : un groupe qui passe
          d'absent à rendu ne décale ni ne remonte les autres (AC18). */}
      {groupes.flatMap((groupe, i) => {
        // Binding inerte : seules les clés que l'explorable rend lui-même restent dans la grille.
        const cles = rendu ? groupe.cles : groupe.cles.filter((k) => horsGrille.has(k))
        const vide: EtatVideGroupe = rendu
          ? etatVideDuGroupe({
              section: groupe.section,
              membres: groupe.membres,
              cles: groupe.cles,
              catalogue: affichage.rendables,
              pilotables,
              allumees: allumeesStore,
              editoriaux: editoriauxSet,
              verrou: false,
            })
          : cles.length > 0 ? 'masquable' : 'absent'
        const repliIci = !rendu && i === rangRepli ? [<React.Fragment key="repli">{repli}</React.Fragment>] : []
        // Accordéon actif (story `backlog-bandeau-4`, D4-7) : une section jamais ouverte n'est pas
        // montée ; un groupe de racine l'est toujours (D4-6). Une section d'accordéon n'est jamais
        // absente : ouverte, elle se rend vide et le dit (le repli de la fiche, s'il y en a un).
        const idSection = groupe.section?.id
        const enAccordeon = idSection !== undefined && accordeon?.actif === true
        if (vide === 'absent' && !enAccordeon) return repliIci
        if (enAccordeon && !accordeon!.doitMonter(idSection!)) return repliIci
        const pilules = pilulesDuGroupe(groupe.membres, pilotables).map((cle) => ({
          cle,
          libelle: ficheVisuLabel(cle),
          active: allumees.has(cle),
        }))
        return [
          ...repliIci,
          <GroupePage
            key={groupe.id}
            id={groupe.id}
            section={groupe.section}
            libelles={libelles[i]}
            pilules={pilules}
            onBasculer={toggleStat}
            onToutEffacer={masquerStats}
            pilulesDansLaPage={pilulesDansLaPage}
            vide={vide === 'absent' ? 'garde' : vide}
            accordeon={enAccordeon ? { visible: accordeon!.estVisible(idSection!), ...accordeon!.voisines(idSection!), onOuvrir: accordeon!.ouvrirParGeste, onRetirerFiltres, etatVide: rendu !== null } : undefined}
          >
            {cles.length > 0 && (
              <GrilleGroupeFiche
                id={groupe.id}
                cles={cles}
                colSpan={(k) => colSpanDe(groupe.largeurs.get(k))}
                rendre={(k) => (horsGrille.has(k) ? rendreHorsGrille(k) : rendu?.renderStat(k) ?? null)}
                sectionDe={sectionDe}
                horsGrille={horsGrille}
              />
            )}
          </GroupePage>,
        ]
      })}
    </>
  )
}
