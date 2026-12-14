// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-perf-index-rang-vms` (B0) — GARDE STATIQUE des index de rang.
 *
 * `/api/taxons/[rang]/[cd_ref]/territoires/` filtre les 6 VMs `observatoire_*`
 * par `WHERE ${RANG_COL[rang]} = $1`. Sans index sur cette colonne, la branche
 * balaie la vue entière : 102 740 buffers et 3 min 40 s de `REFRESH` ne le
 * disent pas, seule la page est lente (F2, F4).
 *
 * Ce que cette garde attrape, et qu'aucun test existant ne voit :
 *
 *   1. **Un index déclaré dans UN SEUL des deux foyers de D2.** `add_indexes.sql`
 *      s'applique à chaud sur une instance servie ; le `create_web_mv*.sql` fait
 *      `DROP + CREATE` et doit donc reposer l'index. Un index absent du script de
 *      VM **disparaît au prochain recreate**, sans une ligne de log — et ce
 *      défaut vivait DÉJÀ en production pour `idx_mailles_famille_zone_obs` (F1).
 *   2. **Un 6ᵉ rang routable ajouté à `RANG_COL`** sans l'index qui va avec.
 *   3. **Un couple refusé sans sa raison écrite** : la valve exige un motif.
 *
 * ⛔ **Itérer sur les VMs, jamais sur les types.** `TERRITOIRE_ORDER` déclare
 * **7 types pour 6 VMs** (`observatoire_protection` sert `pnr` ET `rnn`) : une
 * garde écrite sur les types exigerait deux index sur `protection` et serait
 * rouge à jamais. La déduplication se fait sur `config.vm`.
 *
 * ⚠️ `config.vm` est déjà préfixé par `vm()` (`web.observatoire_commune`) : le
 * nom nu attendu dans un script `.sql` s'obtient en retirant le schéma, jamais
 * en comparant les chaînes telles quelles.
 *
 * `regne` est **hors périmètre par la mesure** (AC02) : `n_distinct` = 2 et une
 * fréquence de valeur dominante de 0,99998 sur une base réelle ⇒ le planner ne choisira
 * jamais l'index (vérifié : `Seq Scan`, 102 740 buffers, index présent ou non).
 * ⚠️ L'interdiction porte sur **ces 6 VMs territoire**, pas sur le dépôt entier :
 * `create_web_mv_calendrier_densite.sql` porte un `idx_ocd_regne` légitime, hors
 * de la portée de cette garde comme de celle d'AC02.
 *
 * Valve : `-- index-rang-exempt: <colonne> — <raison>`, en commentaire SQL, dans le
 * foyer concerné (chacun des deux est vérifié séparément).
 * Patron des gardes du dépôt (`perimetreRegnesCablage.test.ts`,
 * `previewFetchCablage.test.ts`).
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { TERRITOIRE_ORDER, getTerritoireConfig } from '../../territoireConfig'
import { RANG_COL } from '../../taxonRang'

const RACINE = path.join(__dirname, '..', '..', '..', '..')
const SCRIPTS = path.join(RACINE, 'scripts')

/** Foyer 1 de D2 — application à chaud sur une instance servie. */
const FOYER_CHAUD = 'add_indexes.sql'

/**
 * Foyer 2 de D2 — survie au `DROP + CREATE` du script de VM. La correspondance
 * VM → script est celle des scripts de création `scripts/create_web_mv*.sql`.
 */
const SCRIPT_DE_VM: Record<string, string> = {
  observatoire_commune: 'create_web_mv.sql',
  observatoire_znieff: 'create_web_mv_znieff.sql',
  observatoire_ens: 'create_web_mv_ens.sql',
  observatoire_protection: 'create_web_mv_protection.sql',
  observatoire_epci: 'create_web_mv_epci.sql',
  observatoire_mailles: 'create_web_mv_mailles.sql',
}

/**
 * Colonnes qui doivent porter un index — celle de `regne` exclue par la mesure (AC02).
 *
 * ⚠️ L'exclusion porte sur la COLONNE (`RANG_COL.regne`), pas sur la clé de rang. Les
 * deux coïncident aujourd'hui ; filtrer sur la clé rendait la suite INSATISFIABLE le
 * jour où elles divergeraient (une entrée `{ royaume: 'regne' }` aurait fait exiger par
 * un test l'index que l'autre interdit).
 */
const COLONNE_REGNE = RANG_COL.regne
const RANGS_INDEXABLES = Object.values(RANG_COL).filter((col) => col !== COLONNE_REGNE)

/** Les VMs distinctes servies par les 7 types (6 attendues). */
function vmsDistinctes(): string[] {
  const vus = new Set<string>()
  for (const type of TERRITOIRE_ORDER) {
    const config = getTerritoireConfig(type)
    if (!config) continue
    // `config.vm` porte le schéma (`web.`/`mdv.`) — le script SQL, non.
    vus.add(config.vm.replace(/^[^.]+\./, ''))
  }
  return [...vus]
}

interface IndexDeclare {
  nom: string
  table: string
  /** Colonne de TÊTE — la seule qui rende l'index utilisable par `WHERE col = $1`. */
  colonneDeTete: string
  /** `true` si la déclaration porte `CONCURRENTLY` (exigé du seul foyer chaud). */
  concurrent: boolean
}

/**
 * Déclarations d'index d'un script SQL. Deux passes, et l'ORDRE compte.
 *
 * ⛔ **Les commentaires sont retirés AVANT l'aplatissement, et c'est la moitié de
 * la valeur de cette fonction.** L'aplatissement `\s+ → ' '` existe parce que le
 * dépôt écrit ses `CREATE INDEX` sur deux lignes aussi souvent que sur une — mais
 * il détruit du même coup la fin de ligne, seule chose qui borne un commentaire
 * `--`. Sans le retrait préalable, un index **mis en commentaire** (la façon
 * normale de désactiver du SQL) continuait d'être compté comme déclaré : la garde
 * restait VERTE pendant que l'index disparaissait du script, c'est-à-dire
 * exactement le défaut muet de F1 qu'elle existe pour attraper. Vérifié par
 * mutation en revue de code le 2026-09-15 : les 4 `idx_oc_*` commentés, suite
 * verte. Le faux ROUGE symétrique tombe avec : documenter en commentaire pourquoi
 * `regne` n'est pas indexé, en citant le DDL, ne fait plus échouer AC02.
 *
 * ⚠️ Le schéma est OPTIONNEL dans le motif (`(?:\w+\.)?`) : l'exiger rendait le
 * contrôle anti-`regne` muet sur un `CREATE INDEX ... ON observatoire_commune
 * (regne)` écrit sans `web.` — l'index interdit était dans le fichier, le test
 * vert.
 */
function indexDeclares(fichier: string): IndexDeclare[] {
  const chemin = path.join(SCRIPTS, fichier)
  if (!fs.existsSync(chemin)) return []
  const plat = fs
    .readFileSync(chemin, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, ' ') // commentaires de bloc
    .replace(/--[^\n]*/g, ' ') // commentaires de ligne — AVANT l'aplatissement
    .replace(/\s+/g, ' ')
  const motif =
    /CREATE\s+(?:UNIQUE\s+)?INDEX\s+(CONCURRENTLY\s+)?(?:IF\s+NOT\s+EXISTS\s+)?([\w]+)\s+ON\s+(?:[\w]+\.)?([\w]+)\s*(?:USING\s+\w+\s*)?\(\s*([\w]+)/gi
  const out: IndexDeclare[] = []
  let m: RegExpExecArray | null
  while ((m = motif.exec(plat)) !== null) {
    out.push({ concurrent: m[1] !== undefined, nom: m[2], table: m[3], colonneDeTete: m[4] })
  }
  return out
}

/**
 * Valve `index-rang-exempt: <colonne> — <raison>`, posée **en commentaire SQL**.
 *
 * ⛔ Trois durcissements posés en revue de code le 2026-09-15, chacun sur un cas
 * vérifié où la valve s'armait toute seule : (1) la ligne doit être un **commentaire
 * `--`**, sans quoi `COMMENT ON MATERIALIZED VIEW x IS '... index-rang-exempt: famille
 * — bla'` armait la valve, et les 6 scripts finissent tous par un tel `COMMENT` ;
 * (2) la mention en **prose** ne suffit plus (« ⛔ ne jamais poser `index-rang-exempt:
 * phylum — …` ici » armait ce qu'elle interdisait) — le commentaire doit COMMENCER par
 * la valve ; (3) la raison doit porter au moins **quatre caractères de mot**, sinon un
 * tiret seul passait pour une décision alors que la ligne d'à côté promet « une raison
 * est OBLIGATOIRE ».
 *
 * ⚠️ Le jeton attendu est le nom de **COLONNE** (`RANGS_INDEXABLES` dérive des valeurs
 * de `RANG_COL`, pas de ses clés). Les deux coïncident aujourd'hui sur les 5 rangs ; le
 * jour où un rang aura une colonne au nom différent, c'est la colonne qui fait foi.
 */
function valvePosee(fichier: string, colonne: string): boolean {
  const chemin = path.join(SCRIPTS, fichier)
  if (!fs.existsSync(chemin)) return false
  return fs
    .readFileSync(chemin, 'utf8')
    .split('\n')
    .some((l) => {
      const m = /^\s*--\s*index-rang-exempt:\s*(\w+)\s*(.*)$/.exec(l)
      if (m === null || m[1] !== colonne) return false
      // Une raison est OBLIGATOIRE : une valve nue est un oubli, pas une décision.
      return (m[2].match(/[\p{L}\p{N}]/gu) ?? []).length >= 4
    })
}

/** L'index de tête sur `colonne` déclaré pour `table` dans `fichier`, s'il existe. */
function indexDeTete(fichier: string, table: string, colonne: string): IndexDeclare | undefined {
  return indexDeclares(fichier).find((i) => i.table === table && i.colonneDeTete === colonne)
}

describe('B0 — garde statique des index de rang sur les VMs observatoire_*', () => {
  it('les 7 types de TERRITOIRE_ORDER se ramènent à 6 VMs distinctes', () => {
    // ⛔ Si ce compte change, la garde ci-dessous change de sens : `protection`
    // sert `pnr` ET `rnn`, et itérer sur les types la rendrait rouge à jamais.
    expect(vmsDistinctes().sort()).toEqual(Object.keys(SCRIPT_DE_VM).sort())
  })

  it('chaque VM a son script de création connu', () => {
    for (const vmNue of vmsDistinctes()) {
      expect(SCRIPT_DE_VM[vmNue], `VM sans script déclaré : ${vmNue}`).toBeDefined()
      expect(
        fs.existsSync(path.join(SCRIPTS, SCRIPT_DE_VM[vmNue])),
        `script introuvable : ${SCRIPT_DE_VM[vmNue]}`
      ).toBe(true)
    }
  })

  it('tout couple (colonne, VM) porte son index dans LES DEUX foyers de D2', () => {
    const manquants: string[] = []
    for (const vmNue of vmsDistinctes()) {
      const scriptVm = SCRIPT_DE_VM[vmNue]
      for (const colonne of RANGS_INDEXABLES) {
        // ⚠️ La valve est cherchée dans CHAQUE foyer séparément : une exemption
        // posée dans le script de VM ne dispense plus le foyer chaud, et une
        // valve posée dans `add_indexes.sql` n'est plus INERTE (elle l'était, et
        // le message ci-dessous invitait pourtant à l'y écrire).
        for (const foyer of [FOYER_CHAUD, scriptVm]) {
          if (valvePosee(foyer, colonne)) continue
          if (!indexDeTete(foyer, vmNue, colonne)) manquants.push(`${foyer} : ${vmNue}(${colonne})`)
        }
      }
    }
    expect(
      manquants,
      `Index de rang absents d'un foyer :\n  ${manquants.join('\n  ')}\n` +
        `→ un index déclaré dans le SEUL ${FOYER_CHAUD} disparaît au prochain DROP+CREATE ` +
        `de sa VM, en silence (F1). Déclarer le MÊME NOM des deux côtés (D2), ou poser ` +
        `\`-- index-rang-exempt: <colonne> — <raison>\` dans le foyer concerné.`
    ).toEqual([])
  })

  it('le MÊME NOM est employé dans les deux foyers (AC04)', () => {
    // ⛔ Ce contrôle manquait, et son absence était un DÉFAUT ACTIF, pas une
    // omission théorique : `IF NOT EXISTS` teste le NOM, jamais la définition.
    // Deux noms différents pour le même couple (colonne, VM) et la garde restait
    // verte — puis, en base, un `create_web_mv*.sql` rejoué posait `idx_A`, le
    // `add_indexes.sql` suivant ne voyait pas de collision et créait `idx_B` :
    // DEUX index identiques par VM, 26 Mo chacun sur `observatoire_commune`,
    // maintenus à chaque écriture, c'est-à-dire précisément le poids mort que
    // l'AC06 refuse pour `idx_mailles_famille`. Vérifié par mutation le
    // 2026-09-15 : un simple renommage laissait la suite verte.
    const divergents: string[] = []
    for (const vmNue of vmsDistinctes()) {
      const scriptVm = SCRIPT_DE_VM[vmNue]
      for (const colonne of RANGS_INDEXABLES) {
        const chaud = indexDeTete(FOYER_CHAUD, vmNue, colonne)
        const froid = indexDeTete(scriptVm, vmNue, colonne)
        if (chaud && froid && chaud.nom !== froid.nom) {
          divergents.push(`${vmNue}(${colonne}) : ${FOYER_CHAUD} « ${chaud.nom} » ≠ ${scriptVm} « ${froid.nom} »`)
        }
      }
    }
    expect(
      divergents,
      `Noms d'index divergents entre les deux foyers (D2, AC04) :\n  ${divergents.join('\n  ')}\n` +
        `→ \`IF NOT EXISTS\` compare des NOMS : deux noms pour le même couple donnent DEUX ` +
        `index en base après un recreate suivi d'un rejeu du foyer chaud.`
    ).toEqual([])
  })

  it(`chaque index de rang de ${FOYER_CHAUD} est CONCURRENTLY`, () => {
    // ⛔ Le foyer chaud s'applique sur une instance SERVIE. Un `CREATE INDEX` nu y
    // prend un ACCESS EXCLUSIVE LOCK pendant toute la construction — sur une VM de
    // 3,9 M de lignes, c'est le site en panne, pas un ralentissement. L'en-tête du
    // fichier l'interdit en toutes lettres ; rien ne le vérifiait.
    const nus: string[] = []
    for (const vmNue of vmsDistinctes()) {
      for (const colonne of RANGS_INDEXABLES) {
        const i = indexDeTete(FOYER_CHAUD, vmNue, colonne)
        if (i && !i.concurrent) nus.push(`${FOYER_CHAUD} : ${i.nom}`)
      }
    }
    expect(
      nus,
      `Index de rang sans CONCURRENTLY dans le foyer chaud :\n  ${nus.join('\n  ')}\n` +
        `→ ACCESS EXCLUSIVE LOCK sur une VM servie. Le script de VM, lui, n'en a pas ` +
        `besoin (il suit un CREATE, la relation n'est encore servie à personne).`
    ).toEqual([])
  })

  it('regne ne reçoit aucun index sur les 6 VMs territoire (AC02)', () => {
    // ⛔ « sur AUCUNE VM » était FAUX, et le titre du test le disait : corrigé en revue
    // de code le 2026-09-15. La garde ne lit que 7 fichiers (le foyer chaud + les 6
    // scripts de `SCRIPT_DE_VM`), et `scripts/create_web_mv_calendrier_densite.sql`
    // déclare `idx_ocd_regne ON web.observatoire_calendrier_densite (regne, date_iso)`,
    // présent en base et légitime : ce n'est PAS une VM territoire, sa requête n'est pas
    // celle de `/territoires/`, et AC02 ne l'a jamais visé. La portée réelle est « aucune
    // des 6 VMs `observatoire_*` servies par l'UNION cross-VM » — un test qui promet plus
    // large que ce qu'il lit finit par servir d'alibi à ce qu'il ne regarde pas.
    const fautifs: string[] = []
    for (const fichier of [FOYER_CHAUD, ...Object.values(SCRIPT_DE_VM)]) {
      for (const i of indexDeclares(fichier)) {
        if (i.colonneDeTete === COLONNE_REGNE) fautifs.push(`${fichier} : ${i.nom}`)
      }
    }
    expect(
      fautifs,
      `Index sur \`regne\` — mesuré inutile sur une base réelle (fréquence de la dominante ` +
        `0,99998, Seq Scan avec ou sans index) :\n  ${fautifs.join('\n  ')}`
    ).toEqual([])
  })

  it('la garde voit bien des index (sinon elle passerait à vide)', () => {
    // Contrôle anti-tautologie : le motif doit reconnaître les deux styles
    // d'écriture du dépôt (une ligne, et `CREATE INDEX x\n  ON web.y (z);`).
    const chaud = indexDeclares(FOYER_CHAUD)
    const vmCommune = indexDeclares(SCRIPT_DE_VM.observatoire_commune)
    expect(chaud.length).toBeGreaterThan(0)
    expect(vmCommune.length).toBeGreaterThan(0)
    expect(vmCommune.some((i) => i.colonneDeTete === 'insee')).toBe(true)
  })
})
