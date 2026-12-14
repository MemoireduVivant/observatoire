// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Les cartes des deux tables de la page territoire, « Liste des espèces » et « Liste patrimoniale »
 * (story `backlog-sommaire-13b-titres-dans-la-page-cas-limites`, AC7) : extraites de
 * `TerritoirePageClient` pour être rendues à deux positions sans divergence de markup, après la
 * grille (statu quo) ou dans le groupe qui les contient (mode « titres dans la page »).
 *
 * Composants de présentation : l'état (panneau d'infos ouvert, `ref` de capture), les hôtes
 * d'actions et les exports restent dans la page, qui construit UN nœud par table et le place.
 * ⛔ Le conteneur `data-stat-key` (seam de la story 8-9) et l'ancre `data-section` restent dans la
 * page, autour de ces cartes : ils sont verrouillés par le test paramétrique du registre et par la
 * garde des émetteurs d'ancres (`sectionAncresEmetteurs.test.ts`).
 *
 * `TitreTable` : `h3` en mode page (sous le `h2` des sections), `h4` sinon (story 13a, AC13).
 */

import React from 'react'
import dynamic from 'next/dynamic'
import { X } from 'lucide-react'
import { ChartActionsHostProvider } from '@/lib/chart-actions/ChartActionsHostContext'
import type { ChartActionsHost } from '@/lib/chart-actions/chartActionsHost'
import type { StatDefinition, StatInfo } from '@/lib/statsRegistry/types'
import type { ColonneLr } from '@/lib/colonnesLr'
import { statEstIntegrable } from '@/lib/statsRegistry'
import { useAppStore } from '@/store/useAppStore'
import { CIBLE_TACTILE_ISOLEE } from '@/lib/responsive/touchTargets'
import StatInfoBox from '@/components/visu/StatInfoBox'
import { StatCalqueHote } from '@/components/visu/StatCalqueHote'

const ChartExportButton = dynamic(() => import('@/components/export/ChartExportButton'), { ssr: false })
const FilterCountBadge = dynamic(() => import('@/components/FilterCountBadge'), { ssr: false })
const SpeciesTable = dynamic(() => import('@/components/SpeciesTable'), { ssr: false })
const ListePatrimoniale = dynamic(() => import('@/components/ListePatrimoniale'), { ssr: false })

type TitreTable = 'h3' | 'h4'

/** Ce que les deux cartes partagent : le panneau d'infos, le menu d'actions, la page d'origine. */
interface CarteTableCommune {
  cardRef: React.RefObject<HTMLDivElement | null>
  infoOuverte: boolean
  onBasculerInfo: () => void
  onFermerInfo: () => void
  stat: StatDefinition
  TitreTable: TitreTable
  codeZone: string
  fromHref: string
  host: ChartActionsHost
  onDataExport?: () => void
}

/**
 * Le panneau d'infos plein cadre, ouvert par « Infos » du menu : titre, Méthode, Intérêt. La croix
 * ferme par son propre `onClick` (story backlog-cliquables-2, AC3) ; le clic plein cadre est un
 * confort de souris, même geste que `StatInfoBox`.
 */
export function PanneauInfosTable({ titre, TitreTable, onFermer, methode, interet }: { titre: string; TitreTable: TitreTable; onFermer: () => void; methode: React.ReactNode; interet: string }) {
  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events -- confort de souris : au clavier, la croix « Fermer les informations » ferme le panneau
    <div
      className="absolute inset-0 z-10 backdrop-blur-xl rounded-lg p-6 flex flex-col gap-4 overflow-y-auto cursor-pointer fade-in-scale border border-white/30"
      style={{ background: 'rgba(255, 255, 255, 0.85)' }}
      onClick={onFermer}
    >
      <div className="flex items-center justify-between">
        <TitreTable className="text-lg font-semibold" style={{ color: 'var(--color-primary-ink-site)' }}>{titre}</TitreTable>
        <button type="button" aria-label="Fermer les informations" onClick={onFermer} className={`p-1 rounded-full hover:bg-black/10 transition-colors text-gray-400 hover:text-gray-600 inline-flex items-center justify-center ${CIBLE_TACTILE_ISOLEE}`}>
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--color-accent-ink-site)' }}>Méthode</p>
        {methode}
      </div>
      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--color-accent-ink-site)' }}>Intérêt</p>
        <p className="text-sm leading-relaxed text-gray-600">{interet}</p>
      </div>
    </div>
  )
}

const notifierErreur = (m: string) => useAppStore.getState().notify({ type: 'error', message: m })

/** La carte « Liste des espèces ». */
export function CarteListeEspecesTerritoire({ cardRef, infoOuverte, onBasculerInfo, onFermerInfo, stat, TitreTable, codeZone, fromHref, host, onDataExport, onIntegrer }: CarteTableCommune & {
  /** Copie le code d'intégration ; offert seulement si la stat est intégrable (`statEstIntegrable`). */
  onIntegrer: () => void
}) {
  return (
    <div className="container-hover-safe">
    <div className="modern-card z-bottom shadow-xl fade-in-up group" ref={cardRef}>
      {/* Story backlog-smartphone-8 (T7, F4) : la carte est HÔTE du calque de sa liste (racine =
          zone) : au doigt, Infos, Actions et Filtres s'ouvrent DANS la carte. */}
      <StatCalqueHote>
        {infoOuverte && stat.info && (
          <PanneauInfosTable
            titre={stat.title}
            TitreTable={TitreTable}
            onFermer={onFermerInfo}
            methode={<p className="text-sm leading-relaxed text-gray-600">{stat.info.method}</p>}
            interet={stat.info.insight}
          />
        )}
        <SpeciesTable
          codeZone={codeZone}
          noCard={true}
          fromHref={fromHref}
          actionsSlot={
            <div className="flex items-center gap-2">
              <FilterCountBadge affectedByFilters={stat.affectedByFilters ?? []} />
              {/* Story backlog-smartphone-8 (F4) : fin du `hidden group-hover:block` : au doigt, le
                  menu n'existait PAS. Toujours visible, comme les cartes de stat (19-13). */}
              <div>
                <ChartActionsHostProvider value={host}>
                  <ChartExportButton
                    chartRef={cardRef}
                    chartKey="listeEspeces"
                    onShowInfo={stat.info ? onBasculerInfo : undefined}
                    contenuInfos={stat.info ? <StatInfoBox info={stat.info} title={stat.title} onClose={onFermerInfo} methodLabel="Méthode" variante="calque" /> : undefined}
                    onDataExport={onDataExport}
                    onEmbed={statEstIntegrable('listeEspeces') ? onIntegrer : undefined}
                    onError={notifierErreur}
                  />
                </ChartActionsHostProvider>
              </div>
            </div>
          }
        />
      </StatCalqueHote>
    </div>
    </div>
  )
}

/** La carte « Liste patrimoniale » : sa méthode est générée depuis la définition de l'instance. */
export function CarteListePatrimonialeTerritoire({
  cardRef, infoOuverte, onBasculerInfo, onFermerInfo, stat, TitreTable, codeZone, fromHref, host, onDataExport,
  info, infoCalque, phrasePatrimoniale, phraseColonnes, colonnesLr,
}: CarteTableCommune & {
  /** L'info résolue de la stat (texte de l'admin, sinon du registre). */
  info: StatInfo | null
  /** La même méthode pour le calque tactile : phrases générées, puis texte de l'admin. */
  infoCalque: StatInfo | undefined
  phrasePatrimoniale: string
  phraseColonnes: string | null
  colonnesLr: readonly ColonneLr[]
}) {
  return (
    <div className="container-hover-safe">
    <div className="modern-card z-bottom shadow-xl fade-in-up group" ref={cardRef}>
      {/* Story backlog-smartphone-8 (T7, F4) : la carte est HÔTE du calque de sa liste (racine =
          zone) : au doigt, Infos, Actions et Filtres s'ouvrent DANS la carte. */}
      <StatCalqueHote>
        {infoOuverte && info && (
          <PanneauInfosTable
            titre={stat.title}
            TitreTable={TitreTable}
            onFermer={onFermerInfo}
            methode={
              <>
                <p className="text-sm leading-relaxed text-gray-600" data-testid="patrimoniale-methode-definition">{phrasePatrimoniale}</p>
                {phraseColonnes && (
                  <p className="text-sm leading-relaxed text-gray-600" data-testid="patrimoniale-methode-colonnes">{phraseColonnes}</p>
                )}
                {info.method && (
                  <p className="text-sm leading-relaxed text-gray-600">{info.method}</p>
                )}
              </>
            }
            interet={info.insight}
          />
        )}
        <ListePatrimoniale
          codeZone={codeZone}
          colonnesLr={colonnesLr}
          noCard={true}
          fromHref={fromHref}
          actionsSlot={
            <div className="flex items-center gap-2">
              <FilterCountBadge affectedByFilters={stat.affectedByFilters ?? []} />
              {/* Story backlog-smartphone-8 (F4) : fin du `hidden group-hover:block` : au doigt, le
                  menu n'existait PAS. Toujours visible, comme les cartes de stat (19-13). */}
              <div>
                <ChartActionsHostProvider value={host}>
                  <ChartExportButton
                    chartRef={cardRef}
                    chartKey="listePatrimoniale"
                    onShowInfo={info ? onBasculerInfo : undefined}
                    contenuInfos={infoCalque ? <StatInfoBox info={infoCalque} title={stat.title} onClose={onFermerInfo} methodLabel="Méthode" variante="calque" /> : undefined}
                    onDataExport={onDataExport}
                    onError={notifierErreur}
                  />
                </ChartActionsHostProvider>
              </div>
            </div>
          }
        />
      </StatCalqueHote>
    </div>
    </div>
  )
}
