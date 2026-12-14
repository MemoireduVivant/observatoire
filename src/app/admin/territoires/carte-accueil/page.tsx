// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Page admin « Carte d'accueil » (story backlog-admin-14a, groupe Territoires) — Server Component
 * léger. Style et analyse par défaut de la carte choroplèthe de l'accueil Territoires, venus de la
 * page « Carte » (AC9) : tout l'écran vit dans `CarteAccueilPanel`.
 *
 * Story `backlog-territoires-6` (AC8) : la page lit aussi, côté serveur, les zones montrées autour
 * du territoire (`seuil_emprise`, server-only, absente de `GET /api/admin/config`), leur jeton de
 * version, leur date, l'état de l'emprise et les types proposés aux visiteurs.
 *
 * Story `backlog-zones-vides-1-reglage` (AC4) : et les zones sans observation (`zones_affichees`,
 * server-only), avec leur jeton et leur date. Sans effet sur le schéma `mdv`, ce que la carte dit.
 */
import { AdminPage } from '@/components/admin/kit'
import { getAdminConfigCached, getAdminConfigReperes } from '@/lib/adminConfig'
import { DB_SCHEMA } from '@/lib/dbSchema'
import { formaterModifieLe } from '@/lib/formaterModifieLe'
import { isSandboxAdminEnabled } from '@/lib/sandboxAdmin'
import { getSeuilEmpriseStored, lireEtatEmprise } from '@/lib/seuilEmprise'
import { getTypesTerritoire } from '@/lib/territoireConfigServeur'
import { typesProposes } from '@/lib/typesTerritoire'
import { getZonesAfficheesStored } from '@/lib/zonesAfficheesServeur'
import { CarteAccueilPanel } from './CarteAccueilPanel'

export const dynamic = 'force-dynamic'

export default async function CarteAccueilPage() {
  const config = await getAdminConfigCached() // preview-cablage-exempt: l'ecran admin lit la config REELLE de la base, jamais un preview (BAS-0, decision 5)
  const [stocke, reperes, emprise, types, zonesAfficheesStocke] = await Promise.all([
    getSeuilEmpriseStored(),
    getAdminConfigReperes(['seuil_emprise', 'zones_affichees']),
    lireEtatEmprise(),
    getTypesTerritoire(config.territories_config),
    getZonesAfficheesStored(),
  ])
  const repere = reperes?.seuil_emprise
  const repereZonesAffichees = reperes?.zones_affichees

  return (
    <AdminPage
      titre="Carte d’accueil"
      href="/admin/territoires/carte-accueil"
      description="Ce que vos visiteurs voient : les couleurs de la carte de l’accueil Territoires, l’analyse qu’elle ouvre, les filtres qu’elle leur propose et les zones montrées autour du territoire."
    >
      {/* Story backlog-admin-10 (AC8) : « Prévisualiser » seulement si le transport du preview est
          ouvert (bac à sable) : valeur SERVEUR. */}
      <CarteAccueilPanel
        previewDisponible={isSandboxAdminEnabled()}
        zonesMontrees={{
          stocke,
          // `undefined` quand la base n'a pas répondu : rien à contrôler au lot.
          version: reperes ? (repere?.version ?? null) : undefined,
          modifieLe: repere?.modifieA ? formaterModifieLe(repere.modifieA) : null,
          emprise,
          types: typesProposes(types).filter((t) => t.servi).map((t) => ({ key: t.key, libelle: t.libelle })),
        }}
        zonesSansObservation={{
          stocke: zonesAfficheesStocke,
          version: reperes ? (repereZonesAffichees?.version ?? null) : undefined,
          modifieLe: repereZonesAffichees?.modifieA ? formaterModifieLe(repereZonesAffichees.modifieA) : null,
          emprisePubliee: emprise.publiee,
          sansEffet: DB_SCHEMA === 'mdv',
        }}
      />
    </AdminPage>
  )
}
