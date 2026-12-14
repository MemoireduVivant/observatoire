// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { Database } from 'lucide-react'
import { AdminCard } from '@/components/admin/kit'
import { AdminNotice, type TonNotice } from '@/components/admin/AdminNotice'
import type { EtatBarriereSource } from '@/lib/barriereSource'

/**
 * Story backlog-sensibilite-6a (AC6) : l'état de la barrière de la source, en lecture seule.
 * Même information que `barriere_source` dans `/api/health`. Informatif : rien ici ne bloque
 * l'instance ni n'empêche quoi que ce soit (D-R3, la décision appartient au gestionnaire).
 */
const TEXTES: Record<EtatBarriereSource, { etat: string; explication: string; ton: TonNotice }> = {
  ok: {
    etat: 'Observations brutes protégées',
    explication:
      'Le compte avec lequel l’observatoire se connecte à la base ne peut pas lire les observations brutes : seules les données préparées pour la diffusion lui sont accessibles.',
    ton: 'succes',
  },
  rompue: {
    etat: 'Observations brutes lisibles par l’observatoire',
    explication:
      'Le compte avec lequel l’observatoire se connecte à la base peut lire les observations brutes, localisations précises comprises. Un compte séparé, qui ne les lit pas, est recommandé : la personne qui administre votre base le crée en suivant la documentation technique.',
    ton: 'avertissement',
  },
  sans_objet: {
    etat: 'Rien à vérifier',
    explication: 'Cette base ne contient pas de table d’observations GeoNature : la question ne se pose pas.',
    ton: 'info',
  },
  indisponible: {
    etat: 'État illisible pour le moment',
    explication: 'La base n’a pas répondu à temps. Recharger la page pour réessayer.',
    ton: 'info',
  },
}

export function CarteBarriereSource({ etat }: { etat: EtatBarriereSource }) {
  const t = TEXTES[etat]
  return (
    <AdminCard
      titre="Accès de l’observatoire aux observations brutes"
      icone={Database}
      description="Ce que le compte de connexion de l’observatoire peut lire dans votre base. Lecture seule : cet état se change dans la base, pas ici."
    >
      <div data-etat-barriere={etat}>
        <AdminNotice ton={t.ton}>
          <strong>{t.etat}.</strong> {t.explication}
        </AdminNotice>
      </div>
    </AdminCard>
  )
}
