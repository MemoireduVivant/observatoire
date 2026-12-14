// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// preview-lien-exempt: l'écran admin lit la configuration RÉELLE, jamais un preview
// (BAS-1 G2, BAS-0 décision 5) — le middleware efface d'ailleurs le header sur cette branche.
import Link from 'next/link'
import type { AppMode } from '@/lib/appMode'

/**
 * Sous-onglets « Territoires / Espèces » de l'admin (story 12-1, AC5 / D5).
 *
 * Routing par **query param `?monde=`** (whitelist `territoires | especes`, défaut
 * `territoires`, valeur inconnue → défaut) — PAS de sous-route.
 *
 * Story backlog-admin-14a : la navigation par monde a remplacé ces onglets partout, sauf sur une
 * page COMMUNE qui varie selon le monde (Partage). **INV-B (« grisé, pas caché ») est RETIRÉ** :
 * l'onglet d'un monde que l'instance ne publie pas DISPARAÎT, comme le groupe de ce monde dans le
 * menu (AC3). Les réglages de ce monde restent en base, intacts (INV-A). Identité visuelle garde
 * son grisé (décision Q-14, 2026-10-02) : elle n'utilise pas ces onglets.
 *
 * a11y : idiome admin existant (`<nav>` + `Link` + `aria-current="page"`, cf.
 * `AdminSidebar`).
 *
 * Server Component : `activeMonde` est résolu côté serveur via `parseMondeParam`
 * (depuis `searchParams.monde`) — pas de `useSearchParams`, pas de Suspense.
 */

const MONDES = [
  { key: 'territoires', label: 'Territoires' },
  { key: 'especes', label: 'Espèces' },
] as const

export type MondeTab = (typeof MONDES)[number]['key']

/** Le monde (au sens `app_mode`) que pilote chaque onglet. */
const TAB_TO_MONDE: Record<MondeTab, 'territoire' | 'espece'> = {
  territoires: 'territoire',
  especes: 'espece',
}

/**
 * Normalise le param `?monde=` en onglet whitelisté (défaut `territoires`,
 * valeur inconnue/absente → défaut). Pur et testable.
 */
export function parseMondeParam(raw: string | string[] | null | undefined): MondeTab {
  const v = Array.isArray(raw) ? raw[0] : raw
  return v === 'especes' ? 'especes' : 'territoires'
}

/** Vrai si l'onglet `tab` vise un monde que le mode `appMode` ne publie pas (mono-monde opposé). */
export function isMondeTabDisabled(tab: MondeTab, appMode: AppMode): boolean {
  return appMode !== 'dual' && TAB_TO_MONDE[tab] !== appMode
}

/**
 * Résout l'onglet **effectivement actif** : si l'onglet demandé (`?monde=`) cible
 * un monde non publié, on retombe sur l'onglet du monde publié (en mono-monde il
 * n'y en a qu'un). Garantit qu'un onglet rendu porte toujours `aria-current` (sinon
 * AUCUN onglet n'est marqué actif quand `?monde=especes` arrive en mode `territoire`).
 * À utiliser AUSSI côté consommateur pour choisir le panneau à rendre.
 */
export function resolveActiveMonde(requested: MondeTab, appMode: AppMode): MondeTab {
  if (!isMondeTabDisabled(requested, appMode)) return requested
  return appMode === 'espece' ? 'especes' : 'territoires'
}

interface AdminMondeTabsProps {
  appMode: AppMode
  activeMonde: MondeTab
  /** Classe optionnelle sur le conteneur `<nav>`. */
  className?: string
}

export function AdminMondeTabs({ appMode, activeMonde, className }: AdminMondeTabsProps) {
  // Si `?monde=` cible le monde non publié, l'onglet actif effectif est celui du monde publié
  // (jamais « aucun onglet actif »).
  const effectiveActive = resolveActiveMonde(activeMonde, appMode)
  return (
    <nav
      aria-label="Mondes de l'observatoire"
      className={`flex flex-wrap items-end gap-2 ${className ?? ''}`}
    >
      {MONDES.map(({ key, label }) => {
        // Story backlog-admin-14a (AC3) : le monde non publié n'a pas d'onglet, ni grisé ni inerte.
        if (isMondeTabDisabled(key, appMode)) return null
        const isActive = effectiveActive === key

        return (
          <Link
            key={key}
            href={`?monde=${key}`}
            aria-current={isActive ? 'page' : undefined}
            className="px-4 py-2 rounded-t-lg text-sm font-medium transition-colors duration-150"
            style={
              isActive
                ? {
                    background: 'linear-gradient(135deg, rgba(45,80,22,0.12), rgba(45,80,22,0.06))',
                    color: 'var(--color-primary-ink)',
                    border: '1px solid rgba(45,80,22,0.15)',
                    borderBottom: 'none',
                  }
                : {
                    color: 'rgba(45,80,22,0.60)',
                    border: '1px solid transparent',
                  }
            }
          >
            {label}
          </Link>
        )
      })}
    </nav>
  )
}
