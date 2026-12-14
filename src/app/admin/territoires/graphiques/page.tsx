// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Page admin « Territoires › Graphiques » (ex-« Statistiques », onglet Territoires ; story
 * backlog-admin-14a, S3-D5) — Server Component léger.
 *
 * `stats_config`, `kpi_placement` (surface territoire), les explications (`stat-info`) et, depuis
 * 14a, `features.show_header_kpis` (« KPI dans l'en-tête territoire »), écrit par son seul chemin.
 * Le panneau est partagé avec « Espèces › Graphiques » (`src/app/admin/_graphiques`), paramétré
 * par la surface.
 *
 * Story backlog-admin-13b : la page s'enregistre par la barre ; « Prévisualiser » n'existe qu'en
 * bac à sable (valeur SERVEUR).
 */
import { isSandboxAdminEnabled } from '@/lib/sandboxAdmin'
import { AdminPage } from '@/components/admin/kit'
import { StatistiquesPanel } from '../../_graphiques/StatistiquesPanel'
import { getInventaireStatuts } from '@/lib/statutsConfigServer'
import { nommerListesLr } from '@/lib/nomsListesLr'
import { getAdminConfigCached } from '@/lib/adminConfig'
import { getTypesTerritoire } from '@/lib/territoireConfigServeur'
import { typesProposes } from '@/lib/typesTerritoire'
import type { ListeColonneAdmin } from '@/components/admin/ReglageColonnesLr'

export const dynamic = 'force-dynamic'

/**
 * Story `backlog-liste-patrimoniale-colonnes-lr` (AC9) : les Listes rouges de l'inventaire, nommées
 * comme les en-têtes du tableau (mêmes noms de lieux, même repli), avec leur volume. Le volume est
 * celui de l'OBSERVATOIRE entier (catalogue), jamais d'un territoire. Inventaire illisible : `[]`,
 * l'écran le dit.
 */
async function listesColonnesLr(): Promise<ListeColonneAdmin[]> {
  const inventaire = await getInventaireStatuts()
  const noms = await nommerListesLr(inventaire.listes.map((l) => l.cle))
  return inventaire.listes.map((l) => ({ cle: l.cle, libelle: noms[l.cle] ?? 'Liste rouge', nbEspeces: l.nbTaxons }))
}

/**
 * Story `backlog-sommaire-15-reglages-affichage-admin` (AC10) : le type commune est-il proposé aux
 * visiteurs ? Oui, « Voir l’effet sur une page territoire » vise la commune la plus observée ; non,
 * l'accueil Territoires.
 */
async function communeProposee(): Promise<boolean> {
  const config = await getAdminConfigCached() // preview-cablage-exempt: l'ecran admin lit la config REELLE de la base, jamais un preview (BAS-0, decision 5)
  return typesProposes(await getTypesTerritoire(config.territories_config)).some((t) => t.key === 'com')
}

export default async function GraphiquesTerritoiresPage() {
  const [listes, communeServie] = await Promise.all([listesColonnesLr(), communeProposee()])
  return (
    <AdminPage
      titre="Graphiques"
      href="/admin/territoires/graphiques"
      description="Ce que vos visiteurs voient : les graphiques des pages territoire, leur ordre, ceux qui s’ouvrent d’office, et leurs explications."
    >
      <StatistiquesPanel
        context="territoire"
        previewDisponible={isSandboxAdminEnabled()}
        listesColonnesLr={listes}
        communeServie={communeServie}
      />
    </AdminPage>
  )
}
