// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React from 'react'
import { usePathname } from 'next/navigation'
// Les liens vers l'admin passent par `LienAdmin` (valve `preview-lien-exempt` posée là : l'écran
// admin lit la configuration RÉELLE, BAS-0 décision 5). Les liens qui pointent vers le SITE PUBLIC
// rendent `<LienInterne>` (relevé en revue adverse : leur cible n'est pas `/admin`).
import LienInterne from '@/components/LienInterne'
// Story backlog-admin-10 (AC7) : les liens du menu passent par la garde de sortie : quitter une
// page qui porte des modifications non enregistrées demande confirmation.
import { LienAdmin } from './LienAdmin'
import { useContexteBrouillon } from './AdminDraftProvider'
import { Shield } from 'lucide-react'
import { GENERIC_PRODUCT_NAME } from '@/lib/productIdentity'
import { CHEMINS_ADMIN_FERMES_EN_SANDBOX } from '@/lib/sandboxAdmin'
// Le menu et l'en-tête de chaque page lisent le MÊME registre (story backlog-admin-09) :
// une icône de h1 qui diffère de son entrée de menu ne peut plus exister.
import { ENTREE_ACCUEIL, NAV_ITEMS, OPERATOR_NAV_ITEMS, groupesVisibles, type EntreeNavAdmin } from './adminNav'
import type { AppMode } from '@/lib/appModeCore'
import type { VersionLogiciel } from '@/lib/buildInfoCore'
import { LigneVersion } from './LigneVersion'

/**
 * Détermine si un href est le lien "actif" courant. Renvoie true uniquement si :
 * - href === pathname (match exact), OU
 * - pathname commence par href + '/' ET aucun autre href de la liste n'est un préfixe plus long.
 *
 * Garde-fous :
 * - `pathname` null (App Router avant route-ready) → renvoie false
 * - trailing slash dans pathname normalisé (`/admin/x/` matche `/admin/x`)
 * - prefix-overlap résolu (longest-prefix-wins) : sur `/admin/operator/reset-password`,
 *   seul `/admin/operator/reset-password` est actif, pas `/admin/operator` (s'il existait).
 */
function isLinkActive(pathname: string | null, href: string, allHrefs: string[]): boolean {
  if (!pathname) return false
  const norm = pathname.replace(/\/+$/, '') || '/'
  if (norm === href) return true
  // L'accueil n'est actif que sur lui-même : tout chemin hors registre y serait préfixe.
  if (href === '/admin') return false
  if (!norm.startsWith(href + '/')) return false
  // Longest-prefix-wins : si un autre href est plus spécifique, ce n'est pas le bon match.
  return !allHrefs.some(other => other !== href && other.startsWith(href + '/') && (norm === other || norm.startsWith(other + '/')))
}

interface AdminSidebarProps {
  logoData?: string
  logoAlt?: string
  siteTitle?: string
  isOperator?: boolean
  /**
   * Story BAS-3 (AC18) — le visiteur est un anonyme sur l'instance de démonstration.
   *
   * ⚠️ **Le prédicat est calculé par le LAYOUT et passé ici**, jamais recopié dans ce
   * composant : il combine « pas de session » et le flag d'environnement, et un Client
   * Component ne voit ni l'une ni l'autre. Deux prédicats divergeraient au premier changement.
   */
  sandbox?: boolean
  /**
   * Story backlog-admin-14a (AC3) — le mode d'application RÉEL (`getAppMode()`, lu par le layout).
   * Le groupe du monde non publié disparaît entièrement du menu : ni titre, ni lien, ni grisé.
   *
   * ⛔ Jamais le preview (BAS-0, décision 5) : en bac à sable, le visiteur qui règle « Territoires
   * seul » dans son lien explore, il ne publie pas, et garde le groupe Espèces (AC-BAS-6).
   * Défaut `'dual'` : tout le menu, comme avant la prop.
   */
  appMode?: AppMode
  /**
   * Story backlog-admin-22 (AC6, AC8) : la version du logiciel, DÉJÀ formatée par le layout
   * (`getVersionLogiciel`, serveur seul). Absente ou `null` : aucune ligne. En bac à sable anonyme,
   * le layout ne la calcule pas : elle n'est ni dans le HTML ni dans la charge RSC (D7).
   */
  version?: VersionLogiciel | null
}

export function AdminSidebar({ logoData, logoAlt, siteTitle, isOperator = false, sandbox = false, appMode = 'dual', version = null }: AdminSidebarProps) {
  const pathname = usePathname()
  const brouillons = useContexteBrouillon()
  const allHrefs = [...NAV_ITEMS.map(i => i.href), ...OPERATOR_NAV_ITEMS.map(i => i.href)]

  // Story BAS-3 (AC18) — en bac à sable, on retire les entrées qui mènent aux écrans restés
  // FERMÉS (`/admin/analytics`, `/admin/securite`). Un prospect qui les clique atterrit sur un
  // formulaire de mot de passe au milieu d'une démonstration qui promet le contraire : c'est
  // le seul faux pas capable de casser la démonstration alors que tout le reste fonctionne.
  //
  // ⛔ **Le masquage est une CONSÉQUENCE de la fermeture, jamais sa cause.** Il ne remplace
  // ni la garde `auth()` de ces pages, ni le refus d'écriture du middleware. Un back-office
  // dont la défense est l'absence de lien n'est pas défendu. La liste des écrans fermés est
  // nommée UNE seule fois (`CHEMINS_ADMIN_FERMES_EN_SANDBOX`), partagée avec la garde
  // statique de classement (AC7) : deux listes divergeraient au premier écran ajouté.
  const ouverte = (e: EntreeNavAdmin) =>
    // ⚠️ `as readonly string[]` sur la LISTE, jamais `as never` sur la valeur comparée (revue
    // adverse 2026-09-03) : le second éteint tout contrôle de type entre les deux côtés, donc
    // il resterait muet le jour où le `href` du registre changerait de forme — et l'entrée
    // redeviendrait visible vers un écran fermé, sans un mot.
    !sandbox || !(CHEMINS_ADMIN_FERMES_EN_SANDBOX as readonly string[]).includes(e.href)

  // Story backlog-admin-14a (AC1, AC3) — un groupe vidé par le bac à sable (Sécurité) n'est pas
  // rendu : un titre au-dessus du vide serait une entrée fantôme.
  const groupes = groupesVisibles(appMode)
    .map((g) => ({ ...g, entrees: g.entrees.filter(ouverte) }))
    .filter((g) => g.entrees.length > 0)

  const lienNav = ({ href, label, icon: Icon }: EntreeNavAdmin) => {
    const isActive = isLinkActive(pathname, href, allHrefs)
    return (
      <LienAdmin
        key={href}
        href={href}
        aria-current={isActive ? 'page' : undefined}
        className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150"
        style={
          isActive
            ? {
                background: 'linear-gradient(135deg, rgba(45,80,22,0.12), rgba(45,80,22,0.06))',
                color: 'var(--color-primary-ink)',
                border: '1px solid rgba(45,80,22,0.15)',
              }
            : {
                color: 'rgba(45,80,22,0.60)',
                border: '1px solid transparent',
              }
        }
        onMouseEnter={(e) => {
          if (!isActive) {
            e.currentTarget.style.background = 'rgba(45,80,22,0.06)'
            e.currentTarget.style.color = 'var(--color-primary-ink)'
          }
        }}
        onMouseLeave={(e) => {
          if (!isActive) {
            e.currentTarget.style.background = ''
            e.currentTarget.style.color = 'rgba(45,80,22,0.60)'
          }
        }}
      >
        <Icon
          size={20}
          aria-hidden="true"
          style={{ color: isActive ? 'var(--color-primary-ink)' : 'var(--color-accent-ink)' }}
          className="shrink-0"
        />
        <span>{label}</span>
      </LienAdmin>
    )
  }

  // Story backlog-admin-25 : le layout est en `h-screen`, le menu prend la hauteur de l'écran et
  // défile seul si ses liens la dépassent, pendant que la colonne de contenu défile à côté.
  return (
    <aside
      className="w-64 shrink-0 overflow-y-auto flex flex-col"
      style={{
        background: 'linear-gradient(135deg, rgba(255,255,255,0.82), rgba(255,255,255,0.60))',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        borderRight: '1px solid rgba(45, 80, 22, 0.12)',
      }}
    >
      {/* Header */}
      <div className="p-6" style={{ borderBottom: '1px solid rgba(45, 80, 22, 0.10)' }}>
        <LienAdmin href="/admin" className="flex flex-col items-center text-center">
          {logoData && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logoData}
              alt={logoAlt || 'Logo'}
              className="h-20 w-auto max-w-full object-contain mb-4"
            />
          )}
          <h2 className="text-lg text-gradient flex items-center gap-1.5 leading-tight">
            <Shield size={26} className="shrink-0" style={{ color: 'var(--color-accent-ink)' }} />
            Administration
          </h2>
          <p className="text-xs mt-1" style={{ color: 'rgba(45,80,22,0.55)' }}>
            {siteTitle || GENERIC_PRODUCT_NAME}
          </p>
        </LienAdmin>
      </div>

      {/* Navigation */}
      <nav aria-label="Navigation de l’administration" className="flex-1 p-3 space-y-1">
        {lienNav(ENTREE_ACCUEIL)}

        {/* Story backlog-admin-14a (AC1) — un groupe = une liste, nommée par son titre
            (`aria-labelledby`) : les deux liens « Graphiques » se distinguent par leur groupe. */}
        {groupes.map((g) => {
          const idTitre = `admin-nav-groupe-${g.id}`
          return (
            <div key={g.id} className="pt-3">
              <h3
                id={idTitre}
                className="px-3 mb-1 text-[10px] uppercase tracking-wider font-semibold"
                style={{ color: 'rgba(45,80,22,0.55)' }}
              >
                {g.label}
              </h3>
              <ul aria-labelledby={idTitre} className="space-y-1">
                {g.entrees.map((e) => (
                  <li key={e.href}>{lienNav(e)}</li>
                ))}
              </ul>
            </div>
          )
        })}

        {isOperator && (
          <div
            className="mt-4 pt-3"
            style={{ borderTop: '1px solid rgba(45,80,22,0.10)' }}
          >
            <p
              className="px-3 mb-2 text-[10px] uppercase tracking-wider font-semibold"
              style={{ color: 'rgba(180,83,9,0.85)' }}
            >
              Opérateur MDV
            </p>
            {OPERATOR_NAV_ITEMS.map(({ href, label, icon: Icon }) => {
              const isActive = isLinkActive(pathname, href, allHrefs)
              return (
                <LienAdmin
                  key={href}
                  href={href}
                  aria-current={isActive ? 'page' : undefined}
                  className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150"
                  style={
                    isActive
                      ? {
                          background: 'linear-gradient(135deg, rgba(217,119,6,0.18), rgba(217,119,6,0.08))',
                          color: '#92400e',
                          border: '1px solid rgba(217,119,6,0.30)',
                        }
                      : {
                          color: 'rgba(180,83,9,0.80)',
                          border: '1px solid transparent',
                        }
                  }
                  onMouseEnter={(e) => {
                    if (!isActive) {
                      e.currentTarget.style.background = 'rgba(217,119,6,0.08)'
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!isActive) {
                      e.currentTarget.style.background = ''
                    }
                  }}
                >
                  <Icon
                    size={20}
                    aria-hidden="true"
                    style={{ color: isActive ? '#92400e' : '#d97706' }}
                    className="shrink-0"
                  />
                  <span>{label}</span>
                </LienAdmin>
              )
            })}
          </div>
        )}
      </nav>

      {/* Footer : retour au site public, puis version du logiciel */}
      <div className="p-3" style={{ borderTop: '1px solid rgba(45, 80, 22, 0.10)' }}>
        {/* Cible = SITE PUBLIC, pas `/admin` : le décor réglé dans le bac à sable doit
            survivre au « retour au site » (BAS-1bis). Inerte hors flag. */}
        <LienInterne
          href="/"
          onClick={(e) => brouillons?.surClicLien(e, '/')}
          className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150"
          style={{
            color: 'var(--color-primary-ink)',
            border: '1px solid transparent',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'rgba(45,80,22,0.06)'
            e.currentTarget.style.borderColor = 'rgba(45,80,22,0.12)'
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = ''
            e.currentTarget.style.borderColor = 'transparent'
          }}
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24"
               fill="none" stroke="var(--color-accent-ink)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
               className="shrink-0">
            <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
            <polyline points="9 22 9 12 15 12 15 22"/>
          </svg>
          <span>Retour au site</span>
        </LienInterne>
        {/* Story backlog-admin-22 (D2) : sous « Retour au site », discrète, sans icône. */}
        {version && <LigneVersion version={version} />}
      </div>
    </aside>
  )
}
