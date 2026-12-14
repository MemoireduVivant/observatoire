// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Extraction STATIQUE des `statKey` passés à `<FichePromotedChartCard>` — story 28-2.2 (D5).
 *
 * ⚠️ **Outillage de test partagé, pas du code d'application.** Il vit ici, à côté de
 * `stripComments`, parce que DEUX gardes en ont besoin et qu'un second parseur écrit ailleurs
 * divergerait au premier ajout : le rideau R3 de `mobileScrollContainerCablage.test.ts` (« tout
 * ce qui est enveloppé est gardé par G6 ») et le témoin de dénominateur de
 * `mobileMinWidth.test.ts` (« l'ensemble enveloppé est un sous-ensemble de l'ensemble gardé »).
 * Le fichier n'est pas collecté par Vitest (il n'est ni `.test.ts` ni `.spec.ts`) et vit sous un
 * répertoire que les marcheurs de gardes ignorent.
 * ⚠️ **Cette dernière phrase était FAUSSE jusqu'au 2026-09-06** (revue adverse) : les deux
 * `fichiersTs()` n'excluaient que `__tests__` et `node_modules`, donc ils parcouraient
 * `src/test/` — et ce fichier-ci, qui cite `BALISE_CARTE` en littéral de chaîne. Le parseur se
 * lisait lui-même. C'était inoffensif par COÏNCIDENCE (aucun `statKey=` matchable ne suivait),
 * pas par construction. Les deux marcheurs excluent désormais `test` explicitement : la phrase
 * est vraie, et elle est garantie par le code plutôt que par la chance.
 *
 * ── Ce qu'il rend possible, et ce qu'il ferme ────────────────────────────────
 * La garde G6 de 28-2.1 refuse l'ABSENCE de plancher sur un ensemble **postulé** : les
 * `kind:'chart'` des deux registres. C'est l'item différé **28-2.1-B** — *« un rideau
 * d'exhaustivité qui ne dérive pas du site de rendu ne peut prouver que ce qu'il postule »*.
 * Le site de rendu naît en 28-2.2, et sous la meilleure forme possible : les 29 `statKey=`
 * sont TOUS des chaînes littérales, dans trois fichiers. Le dénominateur devient donc un FAIT
 * lisible sur disque, et non une hypothèse.
 *
 * ⛔ **Les `statKey` DYNAMIQUES sont rendus séparément, jamais ignorés.** Un
 * `statKey={cle}` ne casse rien : il rend la page, il passe `tsc`, et il fait simplement
 * DISPARAÎTRE sa carte du dénominateur — le rideau R3 reste vert en ne prouvant plus rien sur
 * elle. C'est exactement la classe d'échec muet que tout ce dispositif existe pour tuer, donc
 * ils sont remontés pour que la garde puisse les NOMMER et exiger une décision.
 */
import { stripComments } from './stripComments'

/** La balise dont on extrait les clés. Écrite une fois. */
export const BALISE_CARTE = '<FichePromotedChartCard'

export interface FichierSource {
  readonly chemin: string
  readonly contenu: string
}

export interface CleEnveloppee {
  readonly cle: string
  readonly chemin: string
  readonly ligne: number
}

export interface SiteDynamique {
  readonly chemin: string
  readonly ligne: number
  /** L'expression telle qu'écrite, pour que le message d'échec la cite. */
  readonly expression: string
}

export interface InventaireEnveloppe {
  /** Un par SITE de rendu (29 aujourd'hui), doublons de clé compris. */
  readonly sites: readonly CleEnveloppee[]
  /** Les clés DISTINCTES enveloppées (27 aujourd'hui). */
  readonly cles: readonly string[]
  /** Les `statKey` que la lecture disque ne peut pas résoudre — jamais silencieux. */
  readonly dynamiques: readonly SiteDynamique[]
}

/** `statKey="x"`, `statKey='x'` ou `statKey={'x'}` — les trois formes littérales. */
const MOTIF_LITTERAL = /\bstatKey\s*=\s*(?:"([^"]*)"|'([^']*)'|\{\s*(?:"([^"]*)"|'([^']*)')\s*\})/
/** N'importe quel `statKey=` — ce qui ne matche pas la forme littérale est dynamique. */
const MOTIF_QUELCONQUE = /\bstatKey\s*=/

/**
 * Découpe le source en balises `<FichePromotedChartCard …>` COMPLÈTES, quel que soit le nombre
 * de lignes et d'attributs qu'elles portent — patron de `chartRenderProviderCablage.test.ts`.
 *
 * ⚠️ La profondeur d'accolades est suivie : le `>` d'un `foo={a > b}` ne ferme pas la balise.
 * ⚠️ L'identifiant doit se CLORE : `<FichePromotedChartCardBis` n'est pas notre balise.
 *
 * ⛔ **L'état de CHAÎNE est suivi, et ce n'est pas une précaution théorique** (relevé en revue
 * adverse le 2026-09-06). `stripComments` CONSERVE le contenu des chaînes — c'est son contrat,
 * les gardes ont besoin de cette matière. Sans le suivi, un `>` écrit dans une valeur
 * d'attribut quotée (`title="a > b"`) ferme la balise trois attributs trop tôt : le `statKey=`
 * qui suit sort du texte, ne matche plus AUCUN des deux motifs, et le site **disparaît de
 * l'inventaire sans passer par `dynamiques`** — une troisième porte, parfaitement muette, dans
 * le dispositif même qui existe pour tuer les échecs muets.
 *
 * ⛔ **La profondeur ne descend JAMAIS sous zéro.** Un `}` non apparié la rendait négative,
 * `depth === 0` n'était plus jamais vrai, et la balise avalait le fichier jusqu'à EOF : elle
 * volait alors le `statKey` du composant VOISIN (l'inventaire nommait une clé qui n'est pas la
 * sienne, à la ligne de la carte) et **tous les sites suivants étaient perdus**.
 *
 * ⚠️ **Une balise non refermée est REMONTÉE, jamais scannée.** Elle sort en `dynamiques` avec
 * sa raison : c'est la seule issue qui respecte la promesse « rien ne disparaît en silence ».
 * La recherche reprend juste après l'identifiant, donc les balises suivantes restent vues.
 */
function balises(contenu: string): { debut: number; texte: string; debutIdx: number; close: boolean }[] {
  const src = stripComments(contenu)
  const out: { debut: number; texte: string; debutIdx: number; close: boolean }[] = []
  const ligneDe = (idx: number): number => {
    let n = 1
    for (let k = 0; k < idx; k++) if (src[k] === '\n') n++
    return n
  }
  let i = 0
  while ((i = src.indexOf(BALISE_CARTE, i)) !== -1) {
    const apres = src[i + BALISE_CARTE.length]
    if (apres !== undefined && /[A-Za-z0-9_$]/.test(apres)) {
      i += BALISE_CARTE.length
      continue
    }
    let depth = 0
    /** La quote OUVRANTE courante, ou `null` hors chaîne. Les familles ne se mélangent pas. */
    let chaine: '"' | "'" | '`' | null = null
    let j = i + BALISE_CARTE.length
    let close = false
    for (; j < src.length; j++) {
      const c = src[j]
      if (chaine !== null) {
        if (c === '\\') { j++; continue }
        if (c === chaine) chaine = null
        continue
      }
      if (c === '"' || c === "'" || c === '`') { chaine = c; continue }
      if (c === '{') depth++
      else if (c === '}') { if (depth > 0) depth-- }
      else if (c === '>' && depth === 0) { close = true; break }
    }
    if (!close) {
      // Balise non refermée : on NOMME le site et on reprend APRÈS l'identifiant — jamais un
      // `slice` jusqu'à EOF, qui volerait le `statKey` du voisin et perdrait tous les suivants.
      out.push({ debut: ligneDe(i), texte: '', debutIdx: i, close: false })
      i += BALISE_CARTE.length
      continue
    }
    out.push({ debut: ligneDe(i), texte: src.slice(i, j + 1), debutIdx: i, close: true })
    i = j + 1
  }
  return out
}

/**
 * Forme PURE — la même fonction sert le disque et les témoins injectés en mémoire.
 * ⛔ Elle lit du CODE, jamais des commentaires : la docstring de `FichePromotedChartCard`
 * et celles des gardes citent la balise en toutes lettres.
 */
export function inventaireEnveloppe(fichiers: readonly FichierSource[]): InventaireEnveloppe {
  const sites: CleEnveloppee[] = []
  const dynamiques: SiteDynamique[] = []
  for (const f of fichiers) {
    for (const b of balises(f.contenu)) {
      if (!b.close) {
        dynamiques.push({
          chemin: f.chemin,
          ligne: b.debut,
          expression: '<FichePromotedChartCard … (balise jamais refermée : source illisible ici)',
        })
        continue
      }
      const m = MOTIF_LITTERAL.exec(b.texte)
      if (m) {
        const cle = m[1] ?? m[2] ?? m[3] ?? m[4] ?? ''
        // La ligne de la BALISE, pas celle du `statKey` : c'est la carte qu'on nomme.
        sites.push({ cle, chemin: f.chemin, ligne: b.debut })
        continue
      }
      const q = MOTIF_QUELCONQUE.exec(b.texte)
      if (q) {
        // Ce qui suit le `=`, borné à la ligne : de quoi citer l'expression fautive.
        const reste = b.texte.slice(q.index).split('\n')[0]
        // ⚠️ La ligne du `statKey=` LUI-MÊME, pas celle de l'ouverture de balise : sur la forme
        // majoritaire (balise coupée par Prettier), l'expression fautive vit 1 à 5 lignes plus
        // bas, et un `chemin:ligne` qui pointe à côté fait chercher au mauvais endroit.
        const avant = b.texte.slice(0, q.index)
        const ligne = b.debut + (avant.match(/\n/g)?.length ?? 0)
        dynamiques.push({ chemin: f.chemin, ligne, expression: reste.trim() })
      }
      // Aucun `statKey` du tout : la prop est REQUISE, `tsc` le dit bruyamment. Rien à ajouter.
    }
  }
  return {
    sites,
    cles: [...new Set(sites.map((s) => s.cle))].sort(),
    dynamiques,
  }
}
