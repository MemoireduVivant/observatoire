// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import LienCodeSource from '@/components/LienCodeSource'
import { getLienCodeSource } from '@/lib/lienCodeSource'

export const metadata = {
  robots: { index: false, follow: false },
}

/**
 * Le pied de la mise en page racine est masqué dans l'iframe d'un tiers : le lien « Code source »
 * y a sa propre ligne. Posée dans la marge basse du graphique, elle ne déborde pas d'un cadre
 * dont la hauteur est fixée par le site qui l'intègre. Une ligne, pas un second `<footer>`.
 */
export default function EmbedLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="embed-layout" style={{ background: '#ffffff', minHeight: '100vh' }}>
      {children}
      <p className="fixed bottom-0 right-2 text-xs leading-4 text-gray-600">
        <LienCodeSource href={getLienCodeSource()} />
      </p>
    </div>
  )
}
