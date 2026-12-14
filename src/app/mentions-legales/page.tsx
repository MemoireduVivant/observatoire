// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { Metadata } from 'next'
// Story BAS-1 (AC2) — porte UNIQUE des surfaces publiques (`getAdminConfigCached` un
// pour un). Sans preview : chemin et cache d'aujourd'hui, à l'identique.
import { getAdminConfigForRequest } from '@/lib/adminConfigEffective'
import LienInterne from '@/components/LienInterne'
import { ANCRE_EXPLICATION_DIFFUSION, EXPLICATION_DIFFUSION, TITRE_EXPLICATION_DIFFUSION } from '@/lib/sensibilite/textesDiffusion'

export const metadata: Metadata = {
  title: 'Mentions légales',
  description: 'Mentions légales de l\'observatoire naturaliste',
}

export default async function MentionsLegalesPage() {
  const config = await getAdminConfigForRequest()
  const text = config.editorial.legal

  return (
    <main className="min-h-screen p-6 max-w-3xl mx-auto">
      <div className="modern-card p-6">
        <h1 className="text-2xl font-bold mb-6">Mentions légales</h1>
        {text ? (
          <div className="text-sm text-gray-700 whitespace-pre-wrap leading-relaxed">{text}</div>
        ) : (
          <p className="text-gray-400 italic">Aucune mention légale configurée.</p>
        )}
        {/* Story backlog-sensibilite-7 (AC6) : la cible du lien « pourquoi ? » des compteurs de
            carte. Section fixe du produit, jamais éditable : elle décrit la règle, pas l'instance. */}
        <section id={ANCRE_EXPLICATION_DIFFUSION} className="mt-8 scroll-mt-6">
          <h2 className="text-lg font-semibold mb-3">{TITRE_EXPLICATION_DIFFUSION}</h2>
          {EXPLICATION_DIFFUSION.map((p) => (
            <p key={p} className="text-sm text-gray-700 leading-relaxed mb-2">{p}</p>
          ))}
        </section>
        <div className="mt-8">
          <LienInterne href="/territoires" className="text-sm text-gray-500 hover:text-gray-700 underline">
            ← Retour à l&apos;accueil
          </LienInterne>
        </div>
      </div>
    </main>
  )
}
