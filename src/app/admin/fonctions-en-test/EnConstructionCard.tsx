// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Carte « En construction » de Fonctions en test : les fonctions déjà réglables mais pas finies,
 * listées par `FONCTIONS_EN_CONSTRUCTION`. Lecture seule : aucun interrupteur, aucune clé écrite,
 * chaque fonction se règle là où elle s'applique et la carte y mène. Un monde que le mode
 * d'application ne publie pas retire ses liens, et une fonction sans lien disparaît (même règle
 * que le menu).
 */
import { Construction } from 'lucide-react'
import { AdminCard } from '@/components/admin/kit'
import { LienAdmin } from '@/components/admin/LienAdmin'
import { BadgeEnConstruction, fonctionsPubliees } from '@/components/admin/EnConstruction'
import type { AppMode } from '@/lib/appModeCore'

export function EnConstructionCard({ appMode = 'dual' }: { appMode?: AppMode }) {
  const fonctions = fonctionsPubliees(appMode)
  if (fonctions.length === 0) return null
  return (
    <AdminCard
      titre="En construction"
      icone={Construction}
      description={
        <>
          Fonctions encore en construction : leur fonctionnement et leur présentation peuvent encore
          changer. Aucun interrupteur ici, chacune se règle là où elle s’applique. <BadgeEnConstruction />
        </>
      }
    >
      <ul data-testid="en-construction" className="space-y-4">
        {fonctions.map(({ nom, aide, liens }) => (
          <li key={nom} className="space-y-1">
            <h3 className="text-sm font-medium text-(--admin-text)">{nom}</h3>
            <p className="text-xs text-(--admin-text-muted)">{aide}</p>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {liens.map(({ href, libelle }) => (
                <LienAdmin key={href} href={href} className="text-xs font-medium text-(--admin-text) underline underline-offset-2">
                  {libelle}
                </LienAdmin>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </AdminCard>
  )
}
