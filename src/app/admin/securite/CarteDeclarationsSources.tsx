// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { ListChecks } from 'lucide-react'
import { AdminCard } from '@/components/admin/kit'
import { AdminNotice } from '@/components/admin/AdminNotice'
import { formaterModifieLe } from '@/lib/formaterModifieLe'
import { LIBELLES_TRAITEMENT, type EtatResumeCouche, type SourceResume } from '@/lib/sensibilite/resumeCouche'

/**
 * Story backlog-sensibilite-8 (AC3) : la déclaration de chaque source, telle que la dernière
 * construction de la couche de diffusion l'a lue, en lecture seule. Informatif : rien ici ne
 * bloque une source (D-R3). Une déclaration s'écrit dans la base (`sensi.declaration_source`),
 * par la personne qui l'administre (`docs/gestionnaire/ce-qui-releve-de-vous.md`).
 */
const nombre = (n: number) => n.toLocaleString('fr-FR')

function LigneSource({ s }: { s: SourceResume }) {
  const nom = s.idSource === null ? 'Source non inscrite' : `Source n° ${s.idSource}`
  const traitement =
    s.traitement !== null
      ? LIBELLES_TRAITEMENT[s.traitement]
      : `Non déclaré : ${nombre(s.nonDiffusees)} observation${s.nonDiffusees > 1 ? 's' : ''} non diffusée${s.nonDiffusees > 1 ? 's' : ''}`
  return (
    <li className="flex flex-wrap justify-between gap-x-4 py-1.5 text-sm" data-source={s.idSource ?? 'non_inscrite'}>
      <span className="font-medium">{nom}</span>
      <span className={s.traitement === null ? 'text-(--admin-warning)' : 'text-(--admin-text)'}>{traitement}</span>
    </li>
  )
}

export function CarteDeclarationsSources({ etat }: { etat: EtatResumeCouche }) {
  return (
    <AdminCard
      titre="Diffusion de chaque source de données"
      icone={ListChecks}
      description="Ce que l’observatoire diffuse de chaque source, selon la déclaration faite pour elle, lu sur la dernière préparation des données. Lecture seule : une déclaration se change dans la base, pas ici."
    >
      <div data-etat-declarations={etat.etat}>
        {etat.etat === 'absente' && (
          <AdminNotice ton="info">
            <strong>Couche de diffusion pas encore construite.</strong> Aucune donnée n’est encore préparée pour le public : la
            personne qui administre votre base déclare chaque source, puis construit la couche.
          </AdminNotice>
        )}
        {etat.etat === 'indisponible' && (
          <AdminNotice ton="info">
            <strong>Illisible pour le moment.</strong> La base n’a pas répondu à temps. Recharger la page pour réessayer.
          </AdminNotice>
        )}
        {etat.etat === 'ok' && <ResumeSources etat={etat} />}
      </div>
    </AdminCard>
  )
}

function ResumeSources({ etat }: { etat: Extract<EtatResumeCouche, { etat: 'ok' }> }) {
  const sansDeclaration = etat.sources.filter((s) => s.traitement === null)
  const nonInscrite = sansDeclaration.some((s) => s.idSource === null)
  return (
    <div className="space-y-3">
      {sansDeclaration.length > 0 ? (
        <AdminNotice ton="avertissement">
          <strong>
            {sansDeclaration.length} source{sansDeclaration.length > 1 ? 's' : ''} sans déclaration.
          </strong>{' '}
          Leurs observations ne sont pas diffusées.
          {nonInscrite && ' Une source non inscrite vient d’un import récent : la personne qui administre votre base l’inscrit, puis la déclare.'}
        </AdminNotice>
      ) : (
        <AdminNotice ton="succes">
          <strong>Chaque source est déclarée.</strong>
        </AdminNotice>
      )}
      {etat.sources.length > 0 && (
        <ul className="divide-y divide-black/10">
          {etat.sources.map((s) => (
            <LigneSource key={s.idSource ?? 'non_inscrite'} s={s} />
          ))}
        </ul>
      )}
      <p className="text-xs text-(--admin-text-muted)">Données préparées le {formaterModifieLe(etat.calculeLe)}</p>
    </div>
  )
}
