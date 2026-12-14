// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * GOLDEN `backlog-lr-territoire-verdict-partage` (AC9) — la Liste rouge retenue par une page
 * TERRITOIRE, sur la réponse publique d'une instance.
 *
 * Ce que la story a corrigé : `joinSpeciesData` gardait la DERNIÈRE ligne Liste rouge reçue de
 * `/api/territoires/statuts` (`Map.set` en boucle), et la route n'a pas d'`ORDER BY` (INV-007).
 * Mesuré sur une instance en service : 309 taxons sur 2 607 affichaient un autre code
 * que leur fiche, `LC → CR` 18 fois. La sélection passe désormais par la règle partagée.
 *
 * Ce que le script vérifie, en LECTURE SEULE (deux `GET` publics) :
 *   1. la route transporte les colonnes que lit la sélection (`cd_type_statut`,
 *      `regroupement_type`, `cd_doc`) — sinon l'instance tourne sur un code d'avant la story, et
 *      le script le DIT au lieu de mesurer du vide ;
 *   2. le verdict de `joinSpeciesData` ne dépend pas de l'ordre des lignes : la réponse rejouée
 *      à l'endroit, à l'envers et mélangée donne le même code pour CHAQUE taxon ;
 *   3. il RE-MESURE le défaut : combien de taxons l'ancienne règle (« dernière ligne lue »)
 *      aurait fait diverger. Zéro sur une instance où une seule Liste rouge est servie par
 *      espèce : le golden le signale, il n'y prouverait rien ;
 *   4. pour les taxons nommés (`--cd-ref`), le code de la page territoire est celui de la FICHE
 *      (`/api/especes/{cd_ref}/identite`, statuts passés à `classifyStatuts`).
 *
 * La configuration admin n'est pas publique : la région de référence et la Liste rouge préférée
 * du tenant se passent en arguments, telles que la base les porte (`statuts_config`,
 * `region_ref`). Instance privée : poser le cookie d'accès dans `OBS_COOKIE`.
 *
 *   npx tsx scripts/golden_lr_territoire_verdict.ts https://observatoire.example.org \
 *     --region INSEER11 --preferee 'LRR|INSEER11' --cd-ref 2473,3814 [--type com] --code 75056
 *
 * Code de sortie : 0 si les vérifications passent, 1 sinon, 2 si l'instance n'est pas à jour.
 */
import { joinSpeciesData } from '../src/utils/dataJoiner'
import { classifyStatuts } from '../src/lib/especeStatuts'
import { DEFINITION_PATRIMONIALE_DEFAUT } from '../src/lib/patrimoniale'
import type { ListeRouge, Statut, SyntheseInsee, Taxonomie } from '../src/types'
import type { EspeceStatutBdc } from '../src/types/fiche-espece'

function argument(nom: string): string | null {
  const i = process.argv.indexOf(`--${nom}`)
  return i > 0 && i + 1 < process.argv.length ? process.argv[i + 1] : null
}

const base = process.argv[2]
if (!base || base.startsWith('--')) {
  console.error('Usage : npx tsx scripts/golden_lr_territoire_verdict.ts <url-instance> --region A,B --preferee "LRR|X" [--cd-ref 1,2] [--type com] --code X')
  process.exit(1)
}
const regionRef = (argument('region') ?? '').split(',').map((c) => c.trim().toUpperCase()).filter(Boolean)
const listePreferee = argument('preferee')?.trim().toUpperCase() || null
const cdRefsNommes = (argument('cd-ref') ?? '').split(',').map((c) => c.trim()).filter(Boolean)
const type = argument('type') ?? 'com'
const code = argument('code') ?? ''
// La route rend 400 sans zone (story backlog-revue-demo, AC6).
if (!code) {
  console.error('--code est requis : /api/territoires/statuts rend 400 sans zone.')
  process.exit(1)
}

const entetes: Record<string, string> = process.env.OBS_COOKIE ? { cookie: process.env.OBS_COOKIE } : {}

async function lireJson<T>(chemin: string): Promise<T> {
  const url = new URL(chemin, base).toString()
  const res = await fetch(url, { headers: entetes, redirect: 'manual' })
  if (res.status !== 200) throw new Error(`${url} → HTTP ${res.status} (instance privée ? poser OBS_COOKIE)`)
  return (await res.json()) as T
}

/** Une espèce par cd_ref, taxonomie minimale : le golden ne regarde que la Liste rouge. */
function joindre(listesRouges: ListeRouge[], cdRefs: string[]) {
  const synthese = cdRefs.map((cdRef) => ({ 'Insee (Synthese!Insee)': 'golden', 'An Obs': 2000, 'Cd Ref': cdRef, 'Nb Obs': 1 }) as SyntheseInsee)
  const taxonomie = cdRefs.map((cdRef) => ({ 'Cd Nom': cdRef, 'CD REF (taxonomie)': cdRef }) as unknown as Taxonomie)
  // Le golden compare la Liste rouge retenue, jamais le verdict patrimonial : la définition n'y
  // change rien.
  return joinSpeciesData(synthese, taxonomie, listesRouges, [] as Statut[], regionRef, listePreferee, DEFINITION_PATRIMONIALE_DEFAUT) // patrimoniale-defaut-exempt: le golden ne lit pas le verdict patrimonial
}

function melanger<T>(items: T[], graine: number): T[] {
  const out = items.slice()
  let x = graine
  for (let i = out.length - 1; i > 0; i--) {
    x = (x * 1103515245 + 12345) % 2147483648
    const j = x % (i + 1)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

async function main() {
  const q = new URLSearchParams({ type, code })
  const { listesRouges } = await lireJson<{ listesRouges: ListeRouge[] }>(`/api/territoires/statuts/?${q}`)
  console.log(`Instance : ${base} — ${listesRouges.length} lignes Liste rouge (type=${type}, code=${code})`)
  console.log(`Région de référence : [${regionRef.join(', ')}] — Liste rouge préférée : ${listePreferee ?? 'aucune'}`)

  // 1. Projection.
  const sansColonnes = listesRouges.filter((l) => l['CD TYPE STATUT (lists!rouges)'] === undefined).length
  if (listesRouges.length > 0 && sansColonnes === listesRouges.length) {
    console.error('✗ La route ne transporte pas `cd_type_statut` : instance sur un code antérieur à la story. Rien à mesurer.')
    process.exit(2)
  }
  let echecs = 0
  if (sansColonnes > 0) {
    console.error(`✗ ${sansColonnes} lignes sans \`cd_type_statut\` : projection partielle.`)
    echecs++
  } else {
    console.log('✓ projection : cd_type_statut, regroupement_type, cd_doc transportés')
  }

  const cdRefs = [...new Set(listesRouges.map((l) => l['CD NOM (lists!rouges)']))]
  const verdict = (lignes: ListeRouge[]) => {
    const m = joindre(lignes, cdRefs)
    return new Map(cdRefs.map((c) => [c, m.get(c)?.listeRouge?.['Code Statut'] ?? null]))
  }

  // 2. Invariance d'ordre.
  const reference = verdict(listesRouges)
  const ordres: Array<[string, ListeRouge[]]> = [
    ['à l’envers', listesRouges.slice().reverse()],
    ['mélangé (graine 1)', melanger(listesRouges, 1)],
    ['mélangé (graine 2)', melanger(listesRouges, 2)],
  ]
  for (const [nom, lignes] of ordres) {
    const v = verdict(lignes)
    const divergents = cdRefs.filter((c) => v.get(c) !== reference.get(c))
    if (divergents.length > 0) {
      console.error(`✗ ordre ${nom} : ${divergents.length} taxons changent de Liste rouge (ex. ${divergents.slice(0, 5).join(', ')})`)
      echecs++
    } else {
      console.log(`✓ ordre ${nom} : même verdict pour les ${cdRefs.length} taxons`)
    }
  }

  // 3. Re-mesure du défaut : l'ancienne règle, dernière ligne lue.
  const derniere = new Map<string, string>()
  for (const l of listesRouges) derniere.set(l['CD NOM (lists!rouges)'], l['Code Statut'])
  const ecarts = cdRefs.filter((c) => (derniere.get(c) ?? null) !== reference.get(c))
  console.log(`  ancienne règle (dernière ligne lue) : ${ecarts.length} taxons sur ${cdRefs.length} auraient affiché un autre code`)
  if (ecarts.length === 0) console.log('  ⚠️ aucun écart re-mesuré : sur cette instance, le golden ne prouve rien du défaut corrigé')

  // 4. Page territoire = fiche, pour les taxons nommés.
  for (const cdRef of cdRefsNommes) {
    const territoire = reference.get(cdRef) ?? null
    const { statuts } = await lireJson<{ statuts: EspeceStatutBdc[] }>(`/api/especes/${cdRef}/identite/`)
    const fiche = classifyStatuts(statuts, regionRef, listePreferee).lr?.code ?? null
    if (territoire === fiche) console.log(`✓ ${cdRef} : territoire ${territoire}, fiche ${fiche}`)
    else {
      console.error(`✗ ${cdRef} : territoire ${territoire}, fiche ${fiche}`)
      echecs++
    }
  }

  process.exit(echecs === 0 ? 0 : 1)
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
})
