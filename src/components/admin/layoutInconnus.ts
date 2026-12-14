// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les réglages inconnus d'un monde de `layout_config`, **nommés pour l'admin** (story
 * `backlog-sommaire-14a`, AC10 et AC11).
 *
 * `resolveLayoutConfig` rend des chemins (`mondes.espece.blocs[2].icone`) : des identifiants du
 * code, qu'un administrateur ne lit pas. Cette fonction traduit ceux qu'elle sait lire, en relisant
 * la valeur stockée au chemin (le titre de la section, le type du bloc, la valeur d'une
 * disposition), et compte les autres. L'écran rend les chemins bruts sous « Détail technique »,
 * jamais ailleurs.
 *
 * ⚠️ Texte de l'admin : il vit ici, dans `src/components/admin/**`, lu par la garde de rédaction,
 * jamais dans `src/lib/**`.
 */

type Objet = Record<string, unknown>

const estObjet = (v: unknown): v is Objet => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Ce que l'écran dit des inconnus d'un monde. */
export interface InconnusNommes {
  /** Chaque inconnu que l'écran sait nommer, en clair, sans doublon. */
  enClair: string[]
  /** Le nombre d'inconnus que l'écran ne sait pas nommer (dont la version de la ligne). */
  nonNommes: number
  /** Tous les chemins bruts, pour « Détail technique ». */
  chemins: string[]
}

/** La valeur stockée à un chemin (`mondes.espece.blocs[1].titre`), `undefined` s'il ne mène nulle part. */
function lireChemin(stored: unknown, chemin: string): unknown {
  let courant: unknown = stored
  for (const segment of chemin.match(/[^.[\]]+/g) ?? []) {
    if (/^\d+$/.test(segment)) courant = Array.isArray(courant) ? courant[Number(segment)] : undefined
    else courant = estObjet(courant) && Object.hasOwn(courant, segment) ? courant[segment] : undefined
  }
  return courant
}

/** « la section « Faune » », ou « une section sans titre » ; `de` donne le complément élidé. */
function nomSection(section: unknown, de = false): string {
  const titre = estObjet(section) && typeof section.titre === 'string' ? section.titre.trim() : ''
  if (titre !== '') return `${de ? 'de ' : ''}la section « ${titre} »`
  return de ? 'd’une section sans titre' : 'une section sans titre'
}

function nomBloc(bloc: unknown): string {
  return estObjet(bloc) && typeof bloc.type === 'string' ? `un bloc de type « ${bloc.type} »` : 'un bloc illisible'
}

/** Un chemin en clair, ou `null` s'il ne se nomme pas. */
function nommer(stored: unknown, chemin: string, libelleGraphique: (cle: string) => string | undefined): string | null {
  const m = /^(mondes\.[a-z]+)(.*)$/.exec(chemin)
  if (!m) return null
  const [, monde, reste] = m
  let r: RegExpExecArray | null

  if (reste === '.presentation.disposition') {
    const valeur = lireChemin(stored, chemin)
    return typeof valeur === 'string' ? `la disposition « ${valeur} »` : 'une disposition inconnue'
  }
  if ((r = /^\.presentation\.sommaire\.([^.[\]]+)$/.exec(reste))) return `le réglage « ${r[1]} » du sommaire`
  if ((r = /^\.presentation\.([^.[\]]+)$/.exec(reste))) return `le réglage d’affichage « ${r[1]} »`

  // Un bloc de type inconnu, à la racine ou dans une section.
  if ((r = /^\.blocs\[(\d+)\]$/.exec(reste))) return `${nomBloc(lireChemin(stored, chemin))} hors section`
  if ((r = /^\.blocs\[(\d+)\]\.blocs\[(\d+)\]$/.exec(reste))) {
    return `${nomBloc(lireChemin(stored, chemin))} dans ${nomSection(lireChemin(stored, `${monde}.blocs[${r[1]}]`))}`
  }

  // Un champ inconnu d'une section, de son style, ou d'un graphique.
  if ((r = /^(\.blocs\[\d+\](?:\.blocs\[\d+\])?)\.style\.([^.[\]]+)$/.exec(reste))) {
    return `le style « ${r[2]} » ${nomSection(lireChemin(stored, `${monde}${r[1]}`), true)}`
  }
  if ((r = /^(\.blocs\[\d+\](?:\.blocs\[\d+\])?)\.([^.[\]]+)$/.exec(reste))) {
    const bloc = lireChemin(stored, `${monde}${r[1]}`)
    if (estObjet(bloc) && bloc.type === 'stat' && typeof bloc.cle === 'string') {
      return `le champ « ${r[2]} » du graphique « ${libelleGraphique(bloc.cle) ?? bloc.cle} »`
    }
    return `le champ « ${r[2]} » ${nomSection(bloc, true)}`
  }

  if ((r = /^\.([^.[\]]+)$/.exec(reste))) return `le champ « ${r[1]} » du rangement`
  return null
}

/**
 * Nomme les inconnus d'un monde. `stored` est la ligne `layout_config` lue (celle que le résolveur
 * a lue) ; `libelleGraphique` nomme un graphique par son titre à l'écran.
 */
export function nommerInconnus(
  inconnus: readonly string[],
  stored: unknown,
  libelleGraphique: (cle: string) => string | undefined = () => undefined,
): InconnusNommes {
  const enClair: string[] = []
  let nonNommes = 0
  for (const chemin of inconnus) {
    const nom = nommer(stored, chemin, libelleGraphique)
    if (nom === null) nonNommes++
    else if (!enClair.includes(nom)) enClair.push(nom)
  }
  return { enClair, nonNommes, chemins: [...inconnus] }
}

/** « a », « a et b », « a, b et c ». */
export function enumerer(elements: readonly string[]): string {
  if (elements.length <= 1) return elements.join('')
  return `${elements.slice(0, -1).join(', ')} et ${elements.at(-1)}`
}

/**
 * La liste à dire, inconnus nommés puis, s'il en reste, le renvoi au détail technique. Vide quand
 * rien ne se nomme : l'appelant dit alors seulement « voir le détail technique ».
 */
export function listeInconnus(n: InconnusNommes): string {
  const parties = [...n.enClair]
  if (n.nonNommes > 0 && parties.length > 0) parties.push('d’autres réglages, nommés dans le détail technique')
  return enumerer(parties)
}
