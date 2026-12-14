// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { ReactNode } from 'react'
import LienInterne from '@/components/LienInterne'
import { Layers, Leaf, ClipboardList, ExternalLink, Activity, ListTodo, ChevronRight, type LucideIcon } from 'lucide-react'
import { AdminCard, EnTeteAdmin } from '@/components/admin/kit'
import { LienAdmin } from '@/components/admin/LienAdmin'
import type { HrefAdmin } from '@/components/admin/adminNav'
import type { ItemResteAFaire } from '@/lib/resteAFaire'
// ⚠️ `@/lib/appModeCore` (noyau PUR) et non `@/lib/appMode` : ce dernier importe `pool` (`pg`) et
// n'est pas bundlable côté navigateur. C'est ce qui permet de DÉRIVER le monde effectif ici, au
// lieu de recopier la règle de `landingFor` (AC5.6 de la story backlog-monde-par-defaut-url-racine).
import { landingFor, mondeDeCible } from '@/lib/appModeCore'
import type { AppMode, Monde } from '@/lib/appModeCore'

/**
 * Page d'accueil admin (story 12-1, AC4) : l'état des lieux de l'observatoire et « Voir mon site ».
 *
 * Story backlog-admin-14a : les réglages qui vivaient ici sont partis là où leur effet se voit, le
 * type d'application et les règnes sur « Périmètre et accueil » (`PerimetreAccueilClient`), l'année
 * de début sur « Présentation des fiches ».
 *
 * Story backlog-admin-15 : un tableau de bord, sans aucun réglage. L'en-tête et « Voir mon site »,
 * puis « État des lieux », dont chaque ligne mène à la page qui la règle, puis « Reste à faire »,
 * calculé côté serveur (`resteAFaire`, valeurs STOCKÉES des seules clés publiques).
 * AC11 : en mode Espèces seul, aucune ligne ne renvoie au groupe Territoires, absent du menu.
 */

const APPLI_LABEL: Record<AppMode, string> = {
  territoire: 'Territoires',
  espece: 'Espèces',
  dual: 'Territoires + Espèces',
}

const MONDE_LABEL: Record<Monde, string> = {
  territoire: 'Territoires',
  espece: 'Espèces',
}

interface AdminHomeClientProps {
  mode: AppMode
  /** Valeur STOCKÉE de `default_world` (`null` = jamais réglée). */
  defaultWorld: Monde | null
  /** Le monde imposé par `APP_DEFAULT_WORLD`, ou `null` (story backlog-admin-04a, AC9). */
  mondeImposeParEnv?: Monde | null
  nbTerritoires: number
  nbVisus: number
  /** La date de la dernière modification d'une clé publique, déjà formatée, `null` sans ligne. */
  derniereModif: string | null
  /** Ce qui manque à l'observatoire (`resteAFaire`, calculé par la page serveur) ; `null` : lecture de la base impossible. */
  resteAFaire: ItemResteAFaire[] | null
}

interface LigneEtat {
  href: HrefAdmin
  icone: LucideIcon
  contenu: ReactNode
}

const STYLE_ICONE_LIGNE = { color: 'var(--color-accent-ink)' }

export function AdminHomeClient({
  mode,
  defaultWorld,
  mondeImposeParEnv = null,
  nbTerritoires,
  nbVisus,
  derniereModif,
  resteAFaire,
}: AdminHomeClientProps) {
  // ⚠️ Source UNIQUE de la vérité affichée, dérivée de `landingFor`, jamais recopiée : le mode est
  // prioritaire sur la préférence, et `APP_DEFAULT_WORLD` sur la valeur stockée.
  const mondeEffectif = mondeDeCible(landingFor(mode, mondeImposeParEnv ?? defaultWorld))

  const lignes: LigneEtat[] = [
    {
      href: '/admin/perimetre',
      icone: Activity,
      contenu: (
        <>
          Votre application : <span className="font-semibold text-gradient">{APPLI_LABEL[mode]}</span>
        </>
      ),
    },
    // D12 : ligne PERMANENTE, quel que soit le mode : c'est le filet. L'effet du réglage reste
    // lisible même quand le contrôle n'est pas à l'écran.
    {
      href: '/admin/perimetre',
      icone: ExternalLink,
      contenu: (
        <>
          Vos visiteurs arrivent d’abord sur :{' '}
          <span className="font-semibold text-gradient">{MONDE_LABEL[mondeEffectif]}</span>
        </>
      ),
    },
  ]
  // AC11 : le groupe Territoires n'est pas au menu d'une instance Espèces seule, on n'y renvoie pas.
  if (mode !== 'espece') {
    lignes.push(
      {
        href: '/admin/territoires',
        icone: Layers,
        contenu: `${nbTerritoires} type${nbTerritoires > 1 ? 's' : ''} de territoire proposé${nbTerritoires > 1 ? 's' : ''} aux visiteurs`,
      },
      {
        href: '/admin/territoires/graphiques',
        icone: Leaf,
        contenu: `${nbVisus} visualisation${nbVisus > 1 ? 's' : ''} active${nbVisus > 1 ? 's' : ''}`,
      },
    )
  }

  return (
    <div className="max-w-5xl space-y-8">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <EnTeteAdmin titre="Accueil" href="/admin" />
        {/* Cible = SITE PUBLIC, pas `/admin` : « Voir mon site » est le geste pivot du prospect
            après un réglage — sans le décor, la démonstration se contredit elle-même (BAS-1bis,
            relevé en revue adverse). Inerte hors flag. */}
        <LienInterne
          href="/"
          target="_blank"
          rel="noopener"
          className="inline-flex items-center gap-2 py-2 px-4 rounded-lg text-(--color-on-accent) text-sm font-medium transition-shadow hover:shadow-md"
          style={{ background: 'var(--color-accent)' }}
        >
          <ExternalLink size={16} aria-hidden="true" />
          Voir mon site
        </LienInterne>
      </div>

      {/* État des lieux (dérivé des configs existantes, pas de nouvelle table). AC8 : chaque ligne
          est un lien vers la page qui la règle ; le lien porte toute la ligne, son nom dit donc ce
          qu'il ouvre (« Votre application : Territoires + Espèces »). */}
      <AdminCard titre="État des lieux" icone={ClipboardList} modifieLe={derniereModif}>
        <ul className="text-sm text-(--admin-text) space-y-1.5">
          {lignes.map(({ href, icone: Icone, contenu }, i) => (
            <li key={i}>
              <LienAdmin href={href} className="inline-flex items-center gap-2 hover:underline">
                <Icone size={15} className="shrink-0" style={STYLE_ICONE_LIGNE} aria-hidden="true" />
                <span>{contenu}</span>
              </LienAdmin>
            </li>
          ))}
        </ul>
      </AdminCard>

      {/* AC9 : une phrase qui commence par un verbe, un lien vers la page qui règle. Liste vide : la
          carte le dit, jamais un titre au-dessus du vide. */}
      <AdminCard titre="Reste à faire" icone={ListTodo}>
        {resteAFaire === null ? (
          <p className="text-sm text-(--admin-text-muted)">Impossible de lire la configuration pour l’instant.</p>
        ) : resteAFaire.length === 0 ? (
          <p className="text-sm text-(--admin-text-muted)">Rien à signaler pour l’instant.</p>
        ) : (
          <ul className="text-sm text-(--admin-text) space-y-1.5">
            {resteAFaire.map(({ phrase, href }) => (
              <li key={phrase}>
                <LienAdmin href={href} className="inline-flex items-center gap-1.5 hover:underline">
                  <ChevronRight size={15} className="shrink-0" style={STYLE_ICONE_LIGNE} aria-hidden="true" />
                  {phrase}
                </LienAdmin>
              </li>
            ))}
          </ul>
        )}
      </AdminCard>
    </div>
  )
}
