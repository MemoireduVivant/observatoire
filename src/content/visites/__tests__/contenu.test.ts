// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La garde de contenu des visites, story `backlog-visites-5-v1-pnr` (D5-5, AC1), partagée avec la
 * story `backlog-visites-6-v2-herpeto`.
 *
 * Le contenu est relu dans le scénario, puis recopié ici : cette garde attrape ce que
 * la relecture laisse passer et qui deviendrait faux devant le public sans qu'aucun test ne rougisse.
 *
 * - une étiquette trop longue pour la bulle (question et action, 140 caractères au plus) ;
 * - un chiffre écrit en dur (« 44 observations ») que le prochain import rendrait faux : la durée
 *   vit dans `duree`, le seul champ où un chiffre est permis ;
 * - un tiret cadratin (règle de typographie du projet) ;
 * - une liaison citée `{{…}}` que l'instance ne déclare pas (le parcours ne serait pas proposé) ;
 * - une adresse de bouton qui n'est ni sortante (`https://…`) ni un chemin interne (`/…`). Une
 *   adresse vide ou `A_DEFINIR` est permise (la carte ne rend pas le bouton) : la liste de ces
 *   adresses à fournir est le travail de `scripts/visites-avant-gel.ts` (story 7) ;
 * - un « Passer » qui reprend à une étape inexistante, ou déjà passée ;
 * - un parcours sans lieux, ou une bulle dont le lieu n'est pas un de ceux de son parcours (fil
 *   d'Ariane, story `backlog-visites-8-habillage`, D8-6, AC7) ;
 * - un geste qui filtre la page (attente `store`) qui n'est pas suivi d'une étape « résultat » :
 *   `jaiVu`, avec un signal `pret` (story `backlog-visites-10-etape-resultat`, AC5). Sans elle, la
 *   visite part ailleurs dès le clic et l'effet du filtre n'est jamais vu.
 *
 * - un filtre posé sur un graphique sans consigne téléphone qui nomme les deux gestes : au doigt,
 *   toucher ouvre le bandeau de l'étiquette, puis son bouton filtre (story
 *   `backlog-visites-11-telephone-bandeau`, D11-3, AC6).
 *
 * Les ancres et leurs clés ont leur propre garde : `src/lib/__tests__/visitesAncresCablage.test.ts`.
 *
 * ⚠️ Le parcours de test (`__test__`) est hors de cette garde : il porte exprès une liaison
 * manquante et une adresse à définir, pour exercer le moteur.
 */
import { describe, it, expect } from 'vitest'
import { CHARGEURS_VISITES } from '@/content/visites'
import { HREF_A_DEFINIR } from '@/lib/visites/cartes'
import { resoudreParcours } from '@/lib/visites/liaisons'
import { hrefRecommencer } from '@/lib/visites/recommencer'
import type { Etape, Parcours, VisitesInstance } from '@/lib/visites/types'

const LONGUEUR_MAX_ETIQUETTE = 140
/** Un lieu du fil d'Ariane : quelques mots, la bulle en aligne trois ou quatre sur une ligne. */
const LONGUEUR_MAX_LIEU = 24
const CHIFFRE = /\d/
const TIRET_CADRATIN = /\u2014/
const LIAISON = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g
const ADRESSE_SORTANTE = /^https?:\/\/\S+$/i

/**
 * Les gestes qui n'ont pas encore leur étape résultat, et la story qui la leur donne (cliquet) :
 * la liste ne fait que rétrécir. Un geste mis en règle sans être retiré d'ici fait rougir la garde.
 */
const RESULTAT_A_VENIR: Readonly<Record<string, string>> = {
  // Vide depuis `backlog-visites-13-retours-2026-10-29` : la V2 a reçu 2.2b et 2.4b.
}

/**
 * Les ancres posées sur un graphique à étiquette tactile (`useEtiquetteTactile`) : au doigt, le
 * premier toucher ouvre le bandeau, le filtre attend son bouton « Filtrer sur … ». À compléter quand
 * une étape vise un autre graphique.
 */
const ANCRES_GRAPHIQUE: ReadonlySet<string> = new Set(['territoire.pheno'])
/** La consigne téléphone nomme les deux gestes : le toucher, puis le bouton du bandeau. */
const DEUX_GESTES = [/\bTouchez\b/, /«\s?Filtrer sur /]

/** Les textes qu'un visiteur lit, avec leur nom. `chiffres` : faux pour la durée, seul champ qui en porte. */
function textesDe(e: Etape): { champ: string; texte: string; chiffres: boolean }[] {
  const t: { champ: string; texte: string | undefined; chiffres: boolean }[] =
    e.forme === 'bulle'
      ? [
          { champ: 'question', texte: e.question, chiffres: true },
          { champ: 'action', texte: e.action, chiffres: true },
          { champ: 'ancrePetit.action', texte: e.ancrePetit?.action, chiffres: true },
        ]
      : [
          { champ: 'surtitre', texte: e.surtitre, chiffres: true },
          { champ: 'titre', texte: e.titre, chiffres: true },
          { champ: 'corps', texte: e.corps, chiffres: true },
          { champ: 'pourVotreStructure', texte: e.pourVotreStructure, chiffres: true },
          { champ: 'avertissement', texte: e.avertissement, chiffres: true },
          { champ: 'duree', texte: e.duree, chiffres: false },
          ...e.boutons.map((b, i) => ({ champ: `boutons[${i}].libelle`, texte: b.libelle, chiffres: true })),
        ]
  return t.filter((x): x is { champ: string; texte: string; chiffres: boolean } => x.texte !== undefined)
}

/** L'étiquette telle que la bulle la lit : la question du personnage, puis l'action. */
function etiquettes(e: Etape): { champ: string; texte: string }[] {
  if (e.forme !== 'bulle') return []
  const avec = (action: string) => [e.question, action].filter(Boolean).join(' ')
  return [
    { champ: 'question + action', texte: avec(e.action) },
    ...(e.ancrePetit?.action ? [{ champ: 'question + ancrePetit.action', texte: avec(e.ancrePetit.action) }] : []),
  ]
}

function fautesDeParcours(p: Parcours, liaisons: Readonly<Record<string, string>>, ou: string): string[] {
  const fautes: string[] = []
  const ids = p.etapes.map((e) => e.id)
  const lieux = p.lieux ?? []
  if (lieux.length === 0) fautes.push(`${ou} : aucun lieu déclaré (fil d'Ariane de la bulle)`)
  for (const lieu of lieux) {
    if (CHIFFRE.test(lieu)) fautes.push(`${ou} (lieux) : un chiffre écrit en dur dans « ${lieu} »`)
    if (TIRET_CADRATIN.test(lieu)) fautes.push(`${ou} (lieux) : un tiret cadratin dans « ${lieu} »`)
    if (lieu.length > LONGUEUR_MAX_LIEU) fautes.push(`${ou} (lieux) : « ${lieu} » dépasse ${LONGUEUR_MAX_LIEU} caractères`)
  }
  // Un lieu deux fois : le fil mettrait toujours le premier en accent. Un retour en arrière reprend
  // le lieu déjà déclaré (2.8b revient à « Espèces »).
  for (const [i, lieu] of lieux.entries()) {
    if (lieux.indexOf(lieu) !== i) fautes.push(`${ou} (lieux) : « ${lieu} » déclaré deux fois`)
  }

  for (const [i, e] of p.etapes.entries()) {
    const ici = `${ou} · ${e.id}`
    if (ids.indexOf(e.id) !== i) fautes.push(`${ici} : identifiant d'étape en double`)

    for (const { champ, texte } of etiquettes(e)) {
      if (texte.length > LONGUEUR_MAX_ETIQUETTE) {
        fautes.push(`${ici} (${champ}) : ${texte.length} caractères, ${LONGUEUR_MAX_ETIQUETTE} au plus`)
      }
    }
    for (const { champ, texte, chiffres } of textesDe(e)) {
      if (chiffres && CHIFFRE.test(texte)) fautes.push(`${ici} (${champ}) : un chiffre écrit en dur`)
      if (TIRET_CADRATIN.test(texte)) fautes.push(`${ici} (${champ}) : un tiret cadratin`)
    }

    if (e.forme === 'bulle' && lieux.length > 0 && (e.lieu === undefined || !lieux.includes(e.lieu))) {
      fautes.push(`${ici} (lieu) : ${e.lieu === undefined ? 'aucun lieu' : `« ${e.lieu} » n'est pas un lieu du parcours`}`)
    }

    if (e.forme === 'bulle' && e.attente.type === 'store') {
      const suivante = p.etapes[i + 1]
      const enRegle = suivante?.forme === 'bulle' && suivante.attente.type === 'jaiVu' && suivante.pret !== undefined
      const exemptee = Object.prototype.hasOwnProperty.call(RESULTAT_A_VENIR, ici)
      if (!enRegle && !exemptee) {
        fautes.push(`${ici} : un geste qui filtre la page, sans étape résultat (jaiVu avec pret) juste après`)
      }
      if (enRegle && exemptee) fautes.push(`${ici} : étape résultat en place, retirer l'exemption de RESULTAT_A_VENIR`)
    }

    if (e.forme === 'bulle' && e.attente.type === 'store' && e.ancre !== undefined && ANCRES_GRAPHIQUE.has(e.ancre)) {
      const petit = e.ancrePetit
      const memeElement = petit !== undefined && petit.ancre === e.ancre && petit.cle === e.cle
      if (!memeElement || !petit.action || !DEUX_GESTES.every((r) => r.test(petit.action!))) {
        fautes.push(`${ici} (ancrePetit.action) : un filtre posé sur un graphique, sans consigne téléphone qui nomme les deux gestes (Touchez…, puis « Filtrer sur … »)`)
      }
    }

    if (e.forme === 'bulle' && e.siPasse?.reprendreA !== undefined) {
      const cible = ids.indexOf(e.siPasse.reprendreA)
      if (cible <= i) fautes.push(`${ici} (siPasse.reprendreA) : « ${e.siPasse.reprendreA} » n'est pas une étape suivante`)
    }
  }

  for (const [, nom] of JSON.stringify(p).matchAll(LIAISON)) {
    const declaree = Object.prototype.hasOwnProperty.call(liaisons, nom) && liaisons[nom] !== ''
    if (!declaree) fautes.push(`${ou} : liaison {{${nom}}} citée mais non déclarée`)
  }

  const resolu = resoudreParcours(p, liaisons)
  if (!resolu) {
    fautes.push(`${ou} : le parcours ne se résout pas sur ses liaisons (la route répondrait 404)`)
    return fautes
  }
  for (const e of resolu.etapes) {
    if (e.forme !== 'carte') continue
    for (const b of e.boutons) {
      if (!('href' in b)) continue
      const h = b.href.trim()
      const permise = h === '' || h === HREF_A_DEFINIR || ADRESSE_SORTANTE.test(h) || h.startsWith('/')
      if (!permise) fautes.push(`${ou} · ${e.id} (bouton « ${b.libelle} ») : adresse « ${b.href} » ni sortante ni interne`)
    }
  }
  return fautes
}

function fautesDeContenu(v: VisitesInstance): string[] {
  const fautes = v.parcours.flatMap((p) => fautesDeParcours(p, v.liaisons, `${v.slug}/${p.id}`))
  if (Object.prototype.hasOwnProperty.call(v.liaisons, 'recommencer') && hrefRecommencer(v.liaisons) === null) {
    fautes.push(`${v.slug} : la liaison recommencer n'est pas une adresse utilisable`)
  }
  return fautes
}

const INSTANCES = Object.keys(CHARGEURS_VISITES).filter((slug) => slug !== '__test__')

describe('visites · garde de contenu (backlog-visites-5-v1-pnr, D5-5)', () => {
  it('anti-vide : la garde lit au moins les visites du PNR et d’herpéto', () => {
    expect(INSTANCES).toEqual(expect.arrayContaining(['pnr-livradois-forez', 'herpetologie']))
  })

  it.each(INSTANCES)('instance `%s` : aucune faute', async (slug) => {
    const { default: v } = await CHARGEURS_VISITES[slug]()
    expect(v.slug).toBe(slug)
    expect(fautesDeContenu(v)).toEqual([])
  })
})

describe('visites · garde de contenu : elle rougit sur une faute injectée (AC1)', () => {
  async function pnr(): Promise<VisitesInstance> {
    return (await CHARGEURS_VISITES['pnr-livradois-forez']()).default
  }

  /** L'instance du PNR avec la bulle `id` modifiée. */
  async function avecBulle(id: string, modif: Partial<Extract<Etape, { forme: 'bulle' }>>): Promise<VisitesInstance> {
    const v = await pnr()
    return {
      ...v,
      parcours: v.parcours.map((p) => ({
        ...p,
        etapes: p.etapes.map((e) => (e.id === id && e.forme === 'bulle' ? { ...e, ...modif } : e)),
      })),
    }
  }

  async function avecCarte(id: string, modif: Partial<Extract<Etape, { forme: 'carte' }>>): Promise<VisitesInstance> {
    const v = await pnr()
    return {
      ...v,
      parcours: v.parcours.map((p) => ({
        ...p,
        etapes: p.etapes.map((e) => (e.id === id && e.forme === 'carte' ? { ...e, ...modif } : e)),
      })),
    }
  }

  it('un texte de 141 caractères', async () => {
    const v = await avecBulle('1.6', { question: undefined, action: 'a'.repeat(141) })
    expect(fautesDeContenu(v)).toEqual(['pnr-livradois-forez/sonneur-omar · 1.6 (question + action) : 141 caractères, 140 au plus'])
    // La limite elle-même passe.
    expect(fautesDeContenu(await avecBulle('1.6', { question: undefined, action: 'a'.repeat(140) }))).toEqual([])
  })

  it('un chiffre, dans une action, une question ou le corps d’une carte ; jamais dans la durée', async () => {
    expect(fautesDeContenu(await avecBulle('1.6', { action: 'Ces 44 observations sont ce que GBIF sait.' }))).toEqual([
      'pnr-livradois-forez/sonneur-omar · 1.6 (action) : un chiffre écrit en dur',
    ])
    expect(fautesDeContenu(await avecBulle('1.3', { question: 'Actif en 2025 ?' }))).toEqual([
      'pnr-livradois-forez/sonneur-omar · 1.3 (question) : un chiffre écrit en dur',
    ])
    expect(fautesDeContenu(await avecCarte('1.0', { corps: 'Une ornière, 8 communes.' }))).toEqual([
      'pnr-livradois-forez/sonneur-omar · 1.0 (corps) : un chiffre écrit en dur',
    ])
    expect(fautesDeContenu(await avecCarte('1.0', { duree: 'Environ 4 min' }))).toEqual([])
  })

  it('un tiret cadratin', async () => {
    expect(fautesDeContenu(await avecBulle('1.7', { action: 'Lisez ses statuts \u2014 vulnérable.' }))).toEqual([
      'pnr-livradois-forez/sonneur-omar · 1.7 (action) : un tiret cadratin',
    ])
  })

  it('une liaison non déclarée', async () => {
    const fautes = fautesDeContenu(await avecBulle('1.5', { siPasse: { aller: '/espece/{{especeAbsente}}/' } }))
    expect(fautes).toContain('pnr-livradois-forez/sonneur-omar : liaison {{especeAbsente}} citée mais non déclarée')
  })

  it('une adresse de bouton ni sortante ni interne ; une adresse vide ou à définir passe', async () => {
    const v = await avecCarte('1.F', { boutons: [{ libelle: 'Suite', href: 'herpetologie.example/visite/' }] })
    expect(fautesDeContenu(v)).toEqual([
      'pnr-livradois-forez/sonneur-omar · 1.F (bouton « Suite ») : adresse « herpetologie.example/visite/ » ni sortante ni interne',
    ])
    const vide = await avecCarte('1.F', { boutons: [{ libelle: 'Suite', href: '' }, { libelle: 'Plus tard', href: HREF_A_DEFINIR }] })
    expect(fautesDeContenu(vide)).toEqual([])
  })

  it('un « Passer » qui reprend à une étape inconnue ou déjà passée', async () => {
    expect(fautesDeContenu(await avecBulle('1.1', { siPasse: { aller: '/territoires/', reprendreA: '1.0' } }))).toEqual([
      'pnr-livradois-forez/sonneur-omar · 1.1 (siPasse.reprendreA) : « 1.0 » n\'est pas une étape suivante',
    ])
  })
})

describe('visites · garde de contenu : le fil d’Ariane (backlog-visites-8-habillage, D8-6, AC7)', () => {
  async function pnrAvec(modif: (p: Parcours) => Parcours): Promise<VisitesInstance> {
    const v = (await CHARGEURS_VISITES['pnr-livradois-forez']()).default
    return { ...v, parcours: v.parcours.map(modif) }
  }
  const bulleAvecLieu = (id: string, lieu: string | undefined) => (p: Parcours): Parcours => ({
    ...p,
    etapes: p.etapes.map((e) => (e.id === id && e.forme === 'bulle' ? { ...e, lieu } : e)),
  })

  it('une bulle sans lieu, ou d’un lieu inconnu', async () => {
    expect(fautesDeContenu(await pnrAvec(bulleAvecLieu('1.3', undefined)))).toEqual([
      'pnr-livradois-forez/sonneur-omar · 1.3 (lieu) : aucun lieu',
    ])
    expect(fautesDeContenu(await pnrAvec(bulleAvecLieu('1.3', 'Ailleurs')))).toEqual([
      'pnr-livradois-forez/sonneur-omar · 1.3 (lieu) : « Ailleurs » n\'est pas un lieu du parcours',
    ])
  })

  it('un parcours sans lieux', async () => {
    expect(fautesDeContenu(await pnrAvec((p) => ({ ...p, lieux: [] })))).toEqual([
      'pnr-livradois-forez/sonneur-omar : aucun lieu déclaré (fil d\'Ariane de la bulle)',
    ])
  })

  it('un lieu déclaré deux fois', async () => {
    expect(fautesDeContenu(await pnrAvec((p) => ({ ...p, lieux: [...(p.lieux ?? []), 'Accueil'] })))).toEqual([
      'pnr-livradois-forez/sonneur-omar (lieux) : « Accueil » déclaré deux fois',
    ])
  })

  it('un lieu trop long, chiffré ou au tiret cadratin', async () => {
    const fautes = fautesDeContenu(
      await pnrAvec((p) => ({ ...p, lieux: [...(p.lieux ?? []), 'Le parc naturel régional du Livradois', 'Zone 5', 'A \u2014 B'] })),
    )
    expect(fautes).toEqual([
      'pnr-livradois-forez/sonneur-omar (lieux) : « Le parc naturel régional du Livradois » dépasse 24 caractères',
      'pnr-livradois-forez/sonneur-omar (lieux) : un chiffre écrit en dur dans « Zone 5 »',
      'pnr-livradois-forez/sonneur-omar (lieux) : un tiret cadratin dans « A \u2014 B »',
    ])
  })
})

describe('visites · le parcours sonneur-omar (backlog-visites-5-v1-pnr, AC1, D5-3, D5-4 ; backlog-visites-12-contenu-v1)', () => {
  async function parcours(): Promise<Parcours> {
    const v = (await CHARGEURS_VISITES['pnr-livradois-forez']()).default
    const p = v.parcours.find((x) => x.id === 'sonneur-omar')
    if (!p) throw new Error('parcours sonneur-omar absent')
    const r = resoudreParcours(p, v.liaisons)
    if (!r) throw new Error('parcours sonneur-omar non résolu')
    return r
  }
  const bulles = (p: Parcours) => p.etapes.flatMap((e) => (e.forme === 'bulle' ? [e] : []))

  it('Omar Motte remplace Élise ; l’ancienne adresse reste un alias (story 13, D13-1, AC2)', async () => {
    const v = (await CHARGEURS_VISITES['pnr-livradois-forez']()).default
    const p = v.parcours.find((x) => x.id === 'sonneur-omar')
    expect(p?.anciensIds).toEqual(['sonneur-elise'])
    expect(v.liaisons.recommencer).toBe('/visite/sonneur-omar/?src=stand')
    const herpeto = (await CHARGEURS_VISITES.herpetologie()).default
    expect(JSON.stringify([v, herpeto])).not.toMatch(/Élise/)
    expect(p?.etapes[0]).toMatchObject({ titre: 'Omar Motte, naturaliste du Livradois' })
  })

  it('la séquence de D12-2, dans l’ordre, départ sur l’accueil territoire (story 12, AC1)', async () => {
    const p = await parcours()
    expect(p.depart).toBe('/territoires/')
    expect(p.etapes.map((e) => e.id)).toEqual([
      '1.0',
      '1.0b', // avant : la carte des communes
      '1.1', // ouvrir le menu du type de zone
      '1.1b', // choisir « Parcs naturels régionaux »
      '1.1c', // après : le contour du parc
      '1.2',
      '1.3', // lecture de la phénologie, puis clic sur mai
      '1.3b', // résultat
      '1.3c', // lecture des Listes rouges
      '1.4',
      '1.4b', // résultat : le cumul
      '1.5',
      '1.5b', // arrivée sur la fiche
      '1.6',
      '1.7',
      '1.8',
      '1.9',
      '1.F',
    ])
    expect(p.etapes[0]).toMatchObject({ forme: 'carte', variante: 'chapitre', duree: 'Environ 5 min' })
    expect(p.etapes.at(-1)).toMatchObject({ forme: 'carte', variante: 'recompense' })
    expect(p.dureeMin).toBe(5)
  })

  it('les attentes, liaisons résolues (D5-3, story 12)', async () => {
    const attentes = Object.fromEntries(bulles(await parcours()).map((e) => [e.id, e.attente]))
    expect(attentes).toEqual({
      '1.0b': { type: 'jaiVu' },
      // Le menu ouvert : son option est à l'écran. Jamais un clic sur l'ancre de l'étape, que le
      // gabarit étroit reporterait sur le bouton « Menu » (`etapeSelonGabarit`).
      '1.1': { type: 'visible', ancre: 'accueil.type-option', cle: 'pnr' },
      '1.1b': { type: 'clic', ancre: 'accueil.type-option', cle: 'pnr' },
      '1.1c': { type: 'jaiVu' },
      '1.2': { type: 'route', chemin: '/territoire/pnr/PNR_LIVRADOIS_FOREZ/' },
      '1.3': { type: 'store', id: 'mois-mai-pose' },
      '1.3b': { type: 'jaiVu' },
      '1.3c': { type: 'jaiVu' },
      '1.4': { type: 'store', id: 'groupe-amphibiens-pose' },
      '1.4b': { type: 'jaiVu' },
      '1.5': { type: 'route', chemin: '/espece/212/' },
      '1.5b': { type: 'jaiVu' },
      '1.6': { type: 'jaiVu' },
      '1.7': { type: 'jaiVu' },
      '1.8': { type: 'jaiVu' },
      '1.9': { type: 'clic', ancre: 'fiche.lien' },
    })
  })

  it('les étapes résultat attendent la page peinte ; elles seules (story 12, AC3)', async () => {
    const pret = Object.fromEntries(bulles(await parcours()).flatMap((e) => (e.pret ? [[e.id, e.pret]] : [])))
    expect(pret).toEqual({
      '1.1c': { type: 'carte-peinte', typeZone: 'pnr' },
      '1.3b': { type: 'territoire-charge' },
      '1.4b': { type: 'territoire-charge' },
    })
  })

  it('avant, après, les lectures et l’arrivée sur la fiche visent la carte entière (D12-3, D12-4, AC4)', async () => {
    const ancres = Object.fromEntries(bulles(await parcours()).map((e) => [e.id, e.ancre]))
    expect(ancres).toMatchObject({
      '1.0b': 'accueil.carte',
      '1.1c': 'accueil.carte',
      '1.3c': 'territoire.listes-rouges',
      '1.5b': 'fiche.entete',
    })
  })

  it('l’arrivée sur le parc cadre les quatre graphiques du haut (story 13, D13-4)', async () => {
    const parId = Object.fromEntries(bulles(await parcours()).map((e) => [e.id, e]))
    expect(parId['1.3'].ancre).toBe('territoire.pheno')
    expect(parId['1.3'].cadrer).toEqual(['territoire.groupes', 'territoire.listes-rouges', 'territoire.statuts-reglementaires'])
  })

  it('les données du parc sont demandées dès la première bulle de l’accueil (story 13, retours du 2026-10-30)', async () => {
    const avecPrechargement = bulles(await parcours()).flatMap((e) => (e.precharger ? [[e.id, e.precharger]] : []))
    expect(avecPrechargement).toEqual([['1.0b', { type: 'territoire', typeZone: 'pnr', code: 'PNR_LIVRADOIS_FOREZ' }]])
  })

  it('une cible du tiroir a sa consigne téléphone, sans que le clic sur « Menu » remplisse l’étape (AC5)', async () => {
    const p = await parcours()
    const parId = Object.fromEntries(bulles(p).map((e) => [e.id, e]))
    for (const id of ['1.1', '1.1b', '1.2']) expect(parId[id].ancrePetit?.action, id).toBeTruthy()
    // 1.1b attend le clic sur l'option : son `ancrePetit` reste l'option elle-même, sinon toucher
    // « Menu » passerait l'étape sans que le parc soit choisi.
    expect(parId['1.1b'].ancrePetit).toMatchObject({ ancre: 'accueil.type-option', cle: 'pnr' })
  })

  it('« Passer » mène là où l’étape menait (D5-4, story 12 AC7)', async () => {
    const siPasse = Object.fromEntries(bulles(await parcours()).flatMap((e) => (e.siPasse ? [[e.id, e.siPasse]] : [])))
    expect(siPasse).toEqual({
      '1.1': { aller: '/territoire/pnr/PNR_LIVRADOIS_FOREZ/', reprendreA: '1.3' },
      '1.1b': { aller: '/territoire/pnr/PNR_LIVRADOIS_FOREZ/', reprendreA: '1.3' },
      '1.2': { aller: '/territoire/pnr/PNR_LIVRADOIS_FOREZ/', reprendreA: '1.3' },
      '1.5': { aller: '/espece/212/' },
    })
  })

  it('chaque bulle porte son lieu : l’accueil, le parc, puis le Sonneur (AC6)', async () => {
    const lieux = bulles(await parcours()).map((e) => `${e.id} ${e.lieu}`)
    expect(lieux).toEqual([
      '1.0b Accueil', '1.1 Accueil', '1.1b Accueil', '1.1c Accueil', '1.2 Accueil',
      '1.3 Le parc', '1.3b Le parc', '1.3c Le parc', '1.4 Le parc', '1.4b Le parc', '1.5 Le parc',
      '1.5b Le Sonneur', '1.6 Le Sonneur', '1.7 Le Sonneur', '1.8 Le Sonneur', '1.9 Le Sonneur',
    ])
  })

  it('la carte de fin mène à la V2 dans le même onglet, en bouton principal (D5-6)', async () => {
    const fin = (await parcours()).etapes.at(-1)
    if (fin?.forme !== 'carte') throw new Error('1.F n’est pas une carte')
    expect(fin.boutons[0]).toEqual({ libelle: 'Continuer', href: 'https://herpetologie.memoireduvivant.com/visite/sonneur-france/' })
  })
})

describe('visites · le parcours sonneur-france (backlog-visites-6-v2-herpeto, AC1, D6-3, D6-4)', () => {
  async function parcours(): Promise<Parcours> {
    const v = (await CHARGEURS_VISITES['herpetologie']()).default
    const p = v.parcours.find((x) => x.id === 'sonneur-france')
    if (!p) throw new Error('parcours sonneur-france absent')
    const r = resoudreParcours(p, v.liaisons)
    if (!r) throw new Error('parcours sonneur-france non résolu')
    return r
  }

  it('la séquence de D13-6, départ sur l’accueil espèce (story 13, AC5)', async () => {
    const p = await parcours()
    expect(p.depart).toBe('/especes/')
    expect(p.etapes.map((e) => e.id)).toEqual([
      '2.0',
      '2.1',
      '2.2', // Vulnérable
      '2.2b', // résultat : la couronne grisée
      '2.3',
      '2.4', // double clic sur Amphibiens dans la couronne
      '2.4b', // résultat
      '2.5', // ouvrir le menu des représentations
      '2.5a', // choisir le tableau
      '2.5b', // le tableau
      '2.5c', // chiffres clés du cadre
      '2.5d', // statuts du cadre
      '2.5e', // liste du cadre
      '2.6',
      '2.7',
      '2.8', // activer les filtres
      '2.8b', // filtrer sur « En danger »
      '2.8c', // la liste filtrée
      '2.9a',
      '2.9b',
      '2.10',
      '2.F',
    ])
    expect(p.etapes[0]).toMatchObject({ forme: 'carte', variante: 'chapitre', titre: 'Omar Motte change d’échelle', duree: 'Environ 5 min' })
    expect(p.etapes.at(-1)).toMatchObject({ forme: 'carte', variante: 'recompense' })
  })

  it('les attentes, liaisons résolues (D6-3, D13-6, D13-8)', async () => {
    const attentes = Object.fromEntries(
      (await parcours()).etapes.flatMap((e) => (e.forme === 'bulle' ? [[e.id, e.attente]] : [])),
    )
    expect(attentes).toEqual({
      '2.1': { type: 'clic', ancre: 'especes.filtres' },
      '2.2': { type: 'store', id: 'lr-nationale-vu' },
      '2.2b': { type: 'jaiVu' },
      '2.3': { type: 'jaiVu' },
      '2.4': { type: 'store', id: 'classe-amphibia-posee' },
      '2.4b': { type: 'jaiVu' },
      '2.5': { type: 'visible', ancre: 'especes.representation-option', cle: 'table' },
      '2.5a': { type: 'route', chemin: '/especes/', requete: { repr: 'table' } },
      '2.5b': { type: 'jaiVu' },
      '2.5c': { type: 'jaiVu' },
      '2.5d': { type: 'jaiVu' },
      '2.5e': { type: 'jaiVu' },
      '2.6': { type: 'route', chemin: '/espece/212/' },
      '2.7': { type: 'route', chemin: '/taxon/classe/914450/' },
      '2.8': { type: 'clic', ancre: 'fiche.optin' },
      '2.8b': { type: 'attribut', ancre: 'fiche.listes-rouges', attribut: 'data-tour-selection', valeur: 'EN' },
      '2.8c': { type: 'jaiVu' },
      '2.9a': { type: 'route', chemin: '/especes/' },
      '2.9b': { type: 'route', chemin: '/espece/78141/' },
      '2.10': { type: 'jaiVu' },
    })
  })

  it('les étapes résultat de la couronne attendent la page peinte ; le cadre du taxon, au large seulement (D13-6)', async () => {
    const bulles = (await parcours()).etapes.flatMap((e) => (e.forme === 'bulle' ? [e] : []))
    expect(Object.fromEntries(bulles.flatMap((e) => (e.pret ? [[e.id, e.pret]] : [])))).toEqual({
      '2.2b': { type: 'filtre-client' },
      '2.4b': { type: 'filtre-client' },
    })
    expect(bulles.filter((e) => e.auLargeSeulement).map((e) => e.id)).toEqual(['2.5b', '2.5c', '2.5d', '2.5e'])
    expect(Object.fromEntries(bulles.map((e) => [e.id, e.ancre]))).toMatchObject({
      '2.2b': 'especes.vue',
      '2.4': 'especes.vue',
      '2.4b': 'especes.vue',
      '2.5c': 'especes.cadre-kpi',
      '2.5d': 'especes.cadre-statuts',
      '2.5e': 'especes.cadre-liste',
      '2.8b': 'fiche.listes-rouges',
      '2.8c': 'fiche.especes',
    })
  })

  it('2.9a : bulle centrée, son bouton ramène à la liste des espèces vulnérables (D6-4)', async () => {
    const e = (await parcours()).etapes.find((x) => x.id === '2.9a')
    if (e?.forme !== 'bulle') throw new Error('2.9a n’est pas une bulle')
    expect(e.ancre).toBeUndefined()
    expect(e.bouton).toEqual({ libelle: 'Revenir aux espèces vulnérables', aller: '/especes/?lr=nationale%3AVU' })
  })

  it('la Vipère et le Sonneur sont cherchés dans la liste qui défile (D6-5)', async () => {
    const dansListe = (await parcours()).etapes.flatMap((e) => (e.forme === 'bulle' && e.dansListe ? [[e.id, e.cle]] : []))
    expect(dansListe).toEqual([['2.3', '212'], ['2.6', '212'], ['2.9b', '78141']])
  })

  it('2.F : les trois boutons gardés, adresses à fournir (D6-8)', async () => {
    const fin = (await parcours()).etapes.at(-1)
    if (fin?.forme !== 'carte') throw new Error('2.F n’est pas une carte')
    expect(fin.boutons.map((b) => b.libelle)).toEqual(['Essayer sur ma base', 'Comment installer un observatoire', 'Recevoir la newsletter'])
  })
})

describe('visites · garde de contenu : l’étape résultat (backlog-visites-10-etape-resultat, AC5)', () => {
  const geste: Etape = { id: 'g', forme: 'bulle', lieu: 'Ici', action: 'Choisissez mai.', attente: { type: 'store', id: 'mois-mai-pose' } }
  const resultat: Etape = {
    id: 'r',
    forme: 'bulle',
    lieu: 'Ici',
    action: 'Regardez la page.',
    attente: { type: 'jaiVu' },
    pret: { type: 'territoire-charge' },
  }
  const instance = (etapes: Etape[]): VisitesInstance => ({
    slug: 'essai',
    liaisons: {},
    parcours: [{ id: 'p', titre: 'P', dureeMin: 1, depart: '/territoires/', lieux: ['Ici'], etapes }],
  })

  it('un geste suivi de son étape résultat passe', () => {
    expect(fautesDeContenu(instance([geste, resultat]))).toEqual([])
  })

  it('un geste suivi d’une étape sans pret, d’une autre attente, ou de rien rougit', () => {
    const { pret: _pret, ...sansPret } = resultat as Extract<Etape, { forme: 'bulle' }>
    const faute = 'essai/p · g : un geste qui filtre la page, sans étape résultat (jaiVu avec pret) juste après'
    expect(fautesDeContenu(instance([geste, sansPret]))).toEqual([faute])
    expect(fautesDeContenu(instance([geste, { ...resultat, attente: { type: 'clic', ancre: 'fiche.lien' } }]))).toEqual([faute])
    expect(fautesDeContenu(instance([geste]))).toEqual([faute])
  })

  it('cliquet arrivé au bout : plus aucune exemption, la V2 est en règle (story 13)', async () => {
    const v = (await CHARGEURS_VISITES['herpetologie']()).default
    expect(Object.keys(RESULTAT_A_VENIR)).toEqual([])
    expect(fautesDeContenu(v)).toEqual([])
  })

  it('la V1 : chaque geste qui filtre a son étape résultat, sans exemption', async () => {
    const v = (await CHARGEURS_VISITES['pnr-livradois-forez']()).default
    expect(Object.keys(RESULTAT_A_VENIR).filter((k) => k.startsWith(`${v.slug}/`))).toEqual([])
    expect(fautesDeContenu(v)).toEqual([])
  })
})

describe('visites · garde de contenu : la consigne téléphone d’un filtre sur un graphique (backlog-visites-11-telephone-bandeau, AC6)', () => {
  const FAUTE = 'essai/p · g (ancrePetit.action) : un filtre posé sur un graphique, sans consigne téléphone qui nomme les deux gestes (Touchez…, puis « Filtrer sur … »)'
  const geste: Extract<Etape, { forme: 'bulle' }> = {
    id: 'g',
    forme: 'bulle',
    lieu: 'Ici',
    ancre: 'territoire.pheno',
    action: 'Cliquez sur mai.',
    attente: { type: 'store', id: 'mois-mai-pose' },
    ancrePetit: { ancre: 'territoire.pheno', action: 'Touchez mai, puis « Filtrer sur Mai ».' },
  }
  const resultat: Etape = { id: 'r', forme: 'bulle', lieu: 'Ici', action: 'Regardez.', attente: { type: 'jaiVu' }, pret: { type: 'territoire-charge' } }
  const instance = (g: Etape): VisitesInstance => ({
    slug: 'essai',
    liaisons: {},
    parcours: [{ id: 'p', titre: 'P', dureeMin: 1, depart: '/territoires/', lieux: ['Ici'], etapes: [g, resultat] }],
  })

  it('les deux gestes nommés, sur le même élément : en règle', () => {
    expect(fautesDeContenu(instance(geste))).toEqual([])
  })

  it('sans consigne téléphone, avec un seul geste, ou sur un autre élément : rougit', () => {
    const { ancrePetit: _p, ...sans } = geste
    void _p
    expect(fautesDeContenu(instance(sans))).toEqual([FAUTE])
    expect(fautesDeContenu(instance({ ...geste, ancrePetit: { ancre: 'territoire.pheno', action: 'Touchez mai.' } }))).toEqual([FAUTE])
    expect(fautesDeContenu(instance({ ...geste, ancrePetit: { ancre: 'territoire.pheno', action: 'Choisissez « Filtrer sur Mai ».' } }))).toEqual([FAUTE])
    expect(fautesDeContenu(instance({ ...geste, ancrePetit: { ancre: 'territoire.filtres-feuille', action: 'Touchez mai, puis « Filtrer sur Mai ».' } }))).toEqual([FAUTE])
  })

  it('une étape de lecture sur le graphique, ou un filtre hors graphique : hors de la règle', () => {
    expect(fautesDeContenu(instance({ ...geste, ancrePetit: undefined, attente: { type: 'jaiVu' } }))).toEqual([])
    expect(fautesDeContenu(instance({ ...geste, ancre: 'territoire.filtre-groupes', ancrePetit: undefined }))).toEqual([])
  })

  it('la V1 : l’étape de la phénologie nomme les deux gestes', async () => {
    const v = (await CHARGEURS_VISITES['pnr-livradois-forez']()).default
    const e = v.parcours[0].etapes.find((x) => x.id === '1.3') as Extract<Etape, { forme: 'bulle' }>
    expect(e.ancre).toBe('territoire.pheno')
    expect(e.ancrePetit?.ancre).toBe('territoire.pheno')
    for (const r of DEUX_GESTES) expect(e.ancrePetit?.action).toMatch(r)
  })
})
