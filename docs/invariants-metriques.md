# Journal des métriques d'invariants — Epic 22

> Support du **rendez-vous trimestriel** (~15 min) et des **3 métriques de succès** de
> l'Epic 22. Lu et partiellement écrit par `scripts/inv-metrics.ts`,
> `scripts/check-doc-drift.ts` et `scripts/check-inv-mutation.ts`.

<!--
  ┌────────────────────────────────────────────────────────────────────────┐
  │  POURQUOI CE FICHIER N'EST **PAS** DANS docs/invariants/  (décision D7) │
  └────────────────────────────────────────────────────────────────────────┘
  `scripts/check-invariant-triggers.ts` s'acquitte pour l'INTÉGRALITÉ d'un diff dès
  qu'une ligne sous `docs/invariants/` est touchée. Un journal rangé là — et écrit
  automatiquement — neutraliserait le 3ᵉ gardien à chaque enregistrement, et de façon
  PERSISTANTE : une PR ayant bloqué une fois porte ce commit dans son `base...HEAD`,
  donc toutes ses signatures ultérieures passeraient sans décision consciente.
  Le mécanisme qui enregistre un blocage neutraliserait le gardien qui l'a produit.

  Le déplacement ne suffit pas : le second chemin d'acquittement (`/INV-\d{3}/` sur
  tout fichier scannable) est fermé par l'entrée `docs/invariants-metriques.md` de
  `SELF_EXCLUDES`. Les DEUX chemins doivent rester fermés.

  ⚠️ `docs/` est dans `SCAN_ROOTS` de `check-anchors.ts` : ne JAMAIS écrire d'ancre
  littérale ici. Les lignes auto-écrites sont assainies (`sanitizeJournalField`).
-->

---

## En-tête — constantes lues au runtime

```
GRAINES: INV-001, INV-002, INV-003, INV-004, INV-005
PROCHAINE-REVUE: 2026-10-01
```

- **`GRAINES` est une CONSTANTE GELÉE**, écrite une fois au point zéro, jamais recalculée. Elle
  reste une grandeur **observable** affichée par `inv-metrics.ts` (« graines gelées »).
  ⚠️ Ne **jamais** la dériver du marqueur `@inv-mutation` : le mini-runbook §6 du registre
  autorise ce marqueur sur un futur invariant du même calibre — la dériver de là **fausserait la
  population des graines**. `GRAINES` se lit à sa source (cette ligne), via `parseGraines`.

> ⚠️ **Le sous-compteur « nés du rituel » a été ABANDONNÉ — story 22-8 (Issue B).** Il valait
> `nb_invariants − |GRAINES|`, c'est-à-dire **« n'est pas une graine »** : une soustraction, pas une
> mesure. Son seuil pouvait donc être atteint **sans qu'aucun trigger du rituel n'ait jamais tiré** —
> *« né du rituel » mesurait « n'est pas une graine ». Une métrique qui atteint son seuil sans que le
> mécanisme ait produit quoi que ce soit est pire qu'aucune métrique.* Le critère de choix (mesure
> directe, sinon abandon) tranchait sur le taux du 3ᵉ gardien mesuré en 22-7 : **1/3,3 > 1/10** ⇒ pas
> de mesure fine sur un mécanisme voué à la suppression. `nb_invariants` et `falsifiables` **restent**
> — grandeurs observables et honnêtes. Rien n'est rebaptisé, rien n'est mis en veille.
- **`PROCHAINE-REVUE` est la SOURCE UNIQUE de la date** (décision D1). Le rendez-vous trimestriel
  automatique **s'y conditionne** : il ne se contente pas de la citer, sinon les deux dérivent dès
  le premier tour. Elle survit aussi à un cron
  auto-désactivé (GitHub coupe les crons après 60 j d'inactivité du dépôt).

### Ce qui est auto-écrit, et ce qui ne l'est pas

| Contenu | Écrit par | Relu par un humain |
|---|---|---|
| § **Revues**, une ligne par trimestre | pré-remplie par le job trimestriel | **oui — c'est la revue** |
| § **Items ouverts** | à la main | oui |
| § **Blocages enregistrés** | `check-doc-drift.ts` (D2/D6), append-only | non, sauf en revue |
| § **Verdicts de mutation** | `check-inv-mutation.ts` (D5), append-only | non, sauf en revue |
| `GRAINES` | **jamais** — constante gelée | — |
| `PROCHAINE-REVUE` | avancée **à la main** en fin de revue (point 8) | oui |

### ⚠️ La limite de M2, écrite noir sur blanc

La table « Blocages enregistrés » ne couvre **que le régime « dérive »** de
`check-doc-drift.ts` (`kind: 'drift'`). N'y figurent **pas** :

- les **hard blocks de `check-anchors.ts`** — ancre cassée, référence morte, home inexistant.
  C'est pourtant le mensonge documentaire *canonique* ;
- les blocages du **rituel** (`check-invariant-triggers.ts`) ;
- les régimes `budget`, `ttl` et `syntax` de `check-doc-drift` lui-même — défauts d'entretien,
  pas mensonges attrapés.

Raison mécanique : les étapes du flux qui écrit le journal sont **fail-fast**, et étendre l'écriture aux
trois gardiens aurait été la clause la plus lourde de l'epic pour un gain marginal. La limite
est donc **écrite** plutôt que corrigée.

Deux autres limites, assumées : le commit d'enregistrement porte `[skip ci]` — il saute donc
**toute** la CI, `e2e.yml` et `native-abi-guard.yml` compris ; et la ligne vit **sur la branche
de PR**, qu'un squash-merge, un rebase ou un abandon peuvent faire disparaître — exactement
comme le log qu'elle remplace.

---

## Revues

> **Colonne 2 = les deux chiffres** (`brut / falsifiables`). Le sous-compteur « nés du rituel » a été
> abandonné (story 22-8, voir §En-tête). Sans `falsifiables` au journal, l'écart avec le brut n'est
> comparable d'un trimestre à l'autre par personne. **M3 tient dans la Note.** Le **drift-budget
> n'est PAS recopié ici** : il a son fichier (`docs/invariants/DRIFT-BUDGET`), le rapport le lit à sa
> source.
>
> **Proxy de M3 — convention.** Une violation trouvée **hors CI** ce trimestre (point 6 de la
> checklist) s'écrit dans la Note préfixée `HORS-CI:` — c'est ce marqueur que `inv-metrics.ts`
> compte. Chaque occurrence est une **preuve datée que le filet a un trou**. Aucune occurrence
> ⇒ le rapport affiche `non renseigné`, **jamais `0`** : un mensonge livré non détecté est
> indiscernable de zéro mensonge livré.

| Date de revue | `nb_invariants` (brut / falsifiables) | M2 (`n candidat(s) · n confirmé(s)`) | Note |
|---|---|---|---|
| 2026-07-21 | 5 (5 graines / 5 falsifiables) | `non mesuré` | Point zéro (story 22-5). `HORS-CI:` INV-003 `web.share_images` — revue adversariale 22-3. Détail : note [a] ci-dessous. |

> **Note [a] — point zéro (2026-07-21).** ⚠️ Réouverture 22-5 (F23b) : la prose du point zéro
> vit ici, **hors de la cellule Note** — cette cellule était de ~1 200 caractères, *à la fois*
> écrite à la main *et* parsée par machine (`countHorsCi`), donc illisible au rendu et fragile à
> un `|` égaré. La colonne Note ne porte plus qu'un marqueur terse.
>
> `falsifiables = 5` est le **résultat mesuré du premier run** de `check-inv-mutation.ts`
> (8 mutations → **8 verdicts `mordante`, 0 tautologique, 0 table périmée**), pas une valeur posée
> d'avance. INV-001 et INV-002 n'avaient jamais été mutés (écartés en 22-3 « déjà non triviaux »,
> raisonnement réfuté pour 004/005 qui mordent tous deux) ; l'écart `brut − falsifiables` est donc
> **nul** au point zéro — c'est son évolution qui informe. La violation réelle d'INV-003
> (`web.share_images`, upload de partage cassé sur tenant `mdv` en 503 **avec CI verte**) a été
> trouvée par la **revue adversariale**, pas par la CI : elle **ne compte pas** dans M2 (qui exige
> un log CI) — refuser de compter une prise réelle qui n'a pas la forme exigée est ce qui rend M2
> crédible. Elle est la **première occurrence** du proxy de M3.

### Taux de tir du 3ᵉ gardien — mesure 22-7 (avant / après recalibrage)

> **Instrument** : un script de mesure (`--n 60`, `--ref main`, `--sha <sha>`), versionné **exprès**
> dans le dépôt de travail, qui tient le rendez-vous : une condition d'arrêt dont l'instrument
> n'est versionné nulle part n'est pas opposable, elle est seulement reconductible.
>
> ⚠️ Taux mesuré **AVANT acquittement par le corps de PR** (absent de l'historique git) : il
> mesure la **qualité de visée**, pas la docilité des auteurs à écrire `inv-none:`.

| Mesure (2026-07-21, 60 derniers non-merge de `main`) | Avant 22-7 | Après 22-7 |
|---|---|---|
| Commits bloqués | **29 / 60** (1 sur 2,1) | **18 / 60** (1 sur 3,3) |
| Extraits déclenchés | 205 | 63 |
| … dont doc / tests / code | 7 · **95** · 103 | **0** · 4 · 59 |
| Par signature | `gate` 70 · `42P01` 43 · `fail-open` 41 · `vm` 27 · `catch-defaut` 18 · `whitelist` 4 · `coalesce-cd-ref` 2 | `gate` 26 · `vm` 18 · `catch-defaut` 17 · `42P01` 2 |
| `f104bdc2` — violation INV-003 **partie en prod** | bloque **par accident** sur **1 seul** trigger, `catch-defaut` (un `} catch {` sans rapport) — **0 signature du schéma en dur** | **3 × `schema-dur`**, INV-003 nommé |
| `3e22b614` — le **fix** de cette violation | 3 × `vm(` | 3 × `vm(` (**inchangé**), **0 × `schema-dur`** |
| 2026-10-01 | 9 (5 graines / 4 falsifiables) | 6 candidat(s) · 0 confirmé(s) | _auto-écrite — à corriger en revue._ M3 : non renseigné. |

**Ce que la mesure dit, sans adoucissement** :

1. **Le gardien nomme désormais la faute** (AC1) : c'était la condition de survie du
   dispositif, elle est remplie. ⚠️ Mais « polarité **inversée** » est un abus de langage,
   et la ligne `3e22b614` du tableau le montre : le **fix continue de bloquer** (3 × `vm(`).
   Le gardien n'a pas appris à distinguer la faute de la correction — il a cessé d'être
   **aveugle** à la faute. C'est un gain réel et c'est tout le gain.
2. **Le bruit structurel a fondu** : 205 → 63 extraits ; les tirs venant de `__tests__/`
   passent de 95 à 4, et ceux venant de `.md` de 7 à **0**. C'est l'effet des AC2/AC3.
3. **Le taux de blocage, lui, reste à 1 sur 3,3 — loin du seuil de 1 sur 10.** Les Dev Notes
   de 22-7 anticipaient ~1 sur 6 ; le réel est **pire**. Les 18 commits restants bloquent sur
   `gate` (26 extraits), `vm(` (18), `catch-defaut` (17) et `42P01` (2) — des signatures **de
   code**, dans du **vrai code**, que la story s'interdit explicitement de toucher (« ne pas
   ajouter de 9ᵉ signature », « ne pas plafonner `inv-none:` »). ⚠️ **Les deux ratios
   divergent, et c'est le fait le plus instructif** : les **extraits** sont divisés par
   **3,3** (205 → 63), les **commits bloqués** seulement par **1,6** (29 → 18). Le bruit
   retiré était largement concentré dans des commits qui bloquaient *déjà* pour une raison
   de code. Retirer le bruit rend le rapport lisible ; ça ne rend pas le gardien discret.

⚠️ **Ce chiffre n'a pas encore de valeur décisionnelle** : la condition d'arrêt s'évalue au
**2026-10-01** sur des PR réelles (d'où le `continue-on-error`), pas sur un rejeu d'historique
écrit avant le recalibrage. Mais il ne laisse pas non plus de place à l'optimisme : sans levier
supplémentaire — et il n'y en a **pas** dans le périmètre autorisé — le rendez-vous conclura à
la **suppression**.

---

## Items ouverts

> Recopiés dans l'issue trimestrielle par `inv-metrics.ts` : le point 7 de la checklist doit
> être répondable **sans ouvrir un fichier**.

- **Candidat `INV-006`** — filtre licence NC appliqué par *chaque* route media. Passe la barre
  d'admission, **bloqué**, reporté derrière un prérequis : un test de **scan** de
  la classe de routes, *prouvé mordant par mutation*. Les ancres-tests disponibles testent le
  classifieur et les routes existantes — la mutation qui compte (une 4ᵉ route livrée sans appel
  au résolveur) ne les ferait pas rougir. Ce serait une ancre tautologique.
- **Calibration du 3ᵉ gardien**, reportée depuis la story 22-4 : les `src/**/__tests__/` ne sont pas
  exclus du scan du rituel (12 des 26 signatures mesurées viennent d'un seul fichier de test).
  À réévaluer **au rendez-vous**, sur données réelles : si le taux de `inv-none:` réflexe monte,
  c'est ici qu'il faut regarder d'abord. Risqué dans l'autre sens : un vrai invariant peut naître
  dans un test.

---

## Blocages enregistrés

> **Auto-écrit** par `scripts/check-doc-drift.ts`, append-only, une rangée par run bloqué.
> Seules les lignes de provenance `ci` comptent dans M2 : une ligne écrite par un run local
> n'est pas « prouvée par un log CI ». Toutes les lignes ont `kind = drift` par construction.

| Date | Provenance | SHA | Fichiers | ID(s) | kind |
|---|---|---|---|---|---|
| 2026-08-05 | ci | 47fcdd4d | src/lib/taxonStatsQueries.ts | INV-004 | drift |
| 2026-08-05 | local | 47fcdd4d | src/lib/especeStatuts.ts, src/lib/taxonStatsQueries.ts | INV-007, INV-004 | drift |
| 2026-08-05 | ci | c0ab5ce6 | src/lib/taxonStatsQueries.ts | INV-004 | drift |
| 2026-08-05 | ci | 276449b2 | src/lib/taxonStatsQueries.ts | INV-004 | drift |
| 2026-08-05 | ci | 316f0ea1 | src/lib/taxonStatsQueries.ts | INV-004 | drift |
| 2026-08-05 | ci | 1497ba31 | src/lib/taxonStatsQueries.ts | INV-004 | drift |
| 2026-08-05 | local | 3bc732a3 | src/lib/taxonStatsQueries.ts | INV-004 | drift |
| 2026-08-05 | ci | 2011c650 | src/lib/taxonStatsQueries.ts | INV-004 | drift |
| 2026-10-21 | local | 5c76afd1 | src/lib/fiches/comptageObsDistinctes.ts | INV-009, INV-013 | drift |

---

## Verdicts de mutation

> **Auto-écrit** par `scripts/check-inv-mutation.ts`, append-only, une rangée par mutation et
> par run. Trois verdicts : `mordante` (l'ancre-test rougit sur une vraie violation) ·
> `tautologique` (elle ne rougit pas — l'invariant n'est pas falsifiable) · `table périmée`
> (la mutation ne s'applique plus — défaut d'entretien de l'outil, **pas** un verdict sur
> l'invariant).
>
> ⚠️ `inv-metrics.ts` ne compte `falsifiable` qu'un invariant dont **toutes les mutations
> déclarées** ont un verdict `mordante` daté de **moins de 14 jours** (fraîcheur évaluée rangée
> par rangée, jamais sur le verdict le plus récent du lot). Une moitié déclarée mais **sans**
> verdict frais fait tomber l'invariant : absence de preuve n'est pas absence de problème — le
> job est hebdomadaire, au-delà de deux cycles la preuve est périmée et le rapport affiche
> `non mesuré`. Une entrée de table n'est pas une preuve.

| Date | ID | Mutation | Verdict |
|---|---|---|---|
| 2026-07-21 | INV-001 | le catch replie sur ON (permissif) au lieu de OFF — le fail-open à l’envers | mordante |
| 2026-07-21 | INV-002 | gateOptions énumère le tableau reçu — un id absent vaut `undefined` (falsy par accident) au lieu de `false` (par contrat) | mordante |
| 2026-07-21 | INV-002 | le shim legacy, territoire-only par contrat, s’applique aussi à la fiche — elle hériterait d’options qu’elle n’a jamais eues | mordante |
| 2026-07-21 | INV-003 | un schéma `web.` hardcodé apparaît dans src/ — 0 / [] silencieux sur tenant mdv | mordante |
| 2026-07-21 | INV-004 | le COMPTAGE d’espèces cesse de replier sous-espèce → espèce : double comptage silencieux | mordante |
| 2026-07-21 | INV-004 | l’ATTRIBUTION DE STATUT est repliée sur cd_ref_sp : les statuts LR de sous-espèces se mélangent | mordante |
| 2026-07-21 | INV-005 | une VM aggregate à fallback gracieux entre dans la liste santé-checkée — restart-loop Coolify toutes les 90 s | mordante |
| 2026-07-21 | INV-005 | le fallback gracieux avale TOUTE erreur codée, pas seulement la relation absente — un vrai bug SQL devient un silence | mordante |
| 2026-07-26 | INV-001 | le catch replie sur ON (permissif) au lieu de OFF — le fail-open à l’envers | mordante |
| 2026-07-26 | INV-002 | gateOptions énumère le tableau reçu — un id absent vaut `undefined` (falsy par accident) au lieu de `false` (par contrat) | mordante |
| 2026-07-26 | INV-002 | le shim legacy, territoire-only par contrat, s’applique aussi à la fiche — elle hériterait d’options qu’elle n’a jamais eues | mordante |
| 2026-07-26 | INV-003 | un schéma `web.` hardcodé apparaît dans src/ — 0 / [] silencieux sur tenant mdv | mordante |
| 2026-07-26 | INV-004 | le COMPTAGE d’espèces cesse de replier sous-espèce → espèce : double comptage silencieux | mordante |
| 2026-07-26 | INV-004 | l’ATTRIBUTION DE STATUT est repliée sur cd_ref_sp : les statuts LR de sous-espèces se mélangent | mordante |
| 2026-07-26 | INV-005 | une VM aggregate à fallback gracieux entre dans la liste santé-checkée — restart-loop Coolify toutes les 90 s | mordante |
| 2026-07-26 | INV-005 | le fallback gracieux avale TOUTE erreur codée, pas seulement la relation absente — un vrai bug SQL devient un silence | mordante |
| 2026-07-27 | INV-001 | le catch replie sur ON (permissif) au lieu de OFF — le fail-open à l’envers | mordante |
| 2026-07-27 | INV-002 | gateOptions énumère le tableau reçu — un id absent vaut `undefined` (falsy par accident) au lieu de `false` (par contrat) | mordante |
| 2026-07-27 | INV-002 | le shim legacy, territoire-only par contrat, s’applique aussi à la fiche — elle hériterait d’options qu’elle n’a jamais eues | mordante |
| 2026-07-27 | INV-003 | un schéma `web.` hardcodé apparaît dans src/ — 0 / [] silencieux sur tenant mdv | mordante |
| 2026-07-27 | INV-004 | le COMPTAGE d’espèces cesse de replier sous-espèce → espèce : double comptage silencieux | mordante |
| 2026-07-27 | INV-004 | l’ATTRIBUTION DE STATUT est repliée sur cd_ref_sp : les statuts LR de sous-espèces se mélangent | mordante |
| 2026-07-27 | INV-005 | une VM aggregate à fallback gracieux entre dans la liste santé-checkée — restart-loop Coolify toutes les 90 s | mordante |
| 2026-07-27 | INV-005 | le fallback gracieux avale TOUTE erreur codée, pas seulement la relation absente — un vrai bug SQL devient un silence | mordante |
| 2026-07-30 | INV-001 | le catch replie sur ON (permissif) au lieu de OFF — le fail-open à l’envers | mordante |
| 2026-07-30 | INV-002 | gateOptions énumère le tableau reçu — un id absent vaut `undefined` (falsy par accident) au lieu de `false` (par contrat) | mordante |
| 2026-07-30 | INV-002 | le shim legacy, territoire-only par contrat, s’applique aussi à la fiche — elle hériterait d’options qu’elle n’a jamais eues | mordante |
| 2026-07-30 | INV-003 | un schéma `web.` hardcodé apparaît dans src/ — 0 / [] silencieux sur tenant mdv | mordante |
| 2026-07-30 | INV-004 | le COMPTAGE d’espèces cesse de replier sous-espèce → espèce : double comptage silencieux | mordante |
| 2026-07-30 | INV-004 | l’ATTRIBUTION DE STATUT est repliée sur cd_ref_sp : les statuts LR de sous-espèces se mélangent | mordante |
| 2026-07-30 | INV-005 | une VM aggregate à fallback gracieux entre dans la liste santé-checkée — restart-loop Coolify toutes les 90 s | mordante |
| 2026-07-30 | INV-005 | le fallback gracieux avale TOUTE erreur codée, pas seulement la relation absente — un vrai bug SQL devient un silence | mordante |
| 2026-08-01 | INV-001 | le catch replie sur ON (permissif) au lieu de OFF — le fail-open à l’envers | mordante |
| 2026-08-01 | INV-002 | gateOptions énumère le tableau reçu — un id absent vaut `undefined` (falsy par accident) au lieu de `false` (par contrat) | mordante |
| 2026-08-01 | INV-002 | le shim legacy, territoire-only par contrat, s’applique aussi à la fiche — elle hériterait d’options qu’elle n’a jamais eues | mordante |
| 2026-08-01 | INV-003 | un schéma `web.` hardcodé apparaît dans src/ — 0 / [] silencieux sur tenant mdv | mordante |
| 2026-08-01 | INV-004 | le COMPTAGE d’espèces cesse de replier sous-espèce → espèce : double comptage silencieux | mordante |
| 2026-08-01 | INV-004 | l’ATTRIBUTION DE STATUT est repliée sur cd_ref_sp : les statuts LR de sous-espèces se mélangent | mordante |
| 2026-08-01 | INV-005 | une VM aggregate à fallback gracieux entre dans la liste santé-checkée — restart-loop Coolify toutes les 90 s | mordante |
| 2026-08-01 | INV-005 | le fallback gracieux avale TOUTE erreur codée, pas seulement la relation absente — un vrai bug SQL devient un silence | mordante |
| 2026-08-03 | INV-001 | le catch replie sur ON (permissif) au lieu de OFF — le fail-open à l’envers | mordante |
| 2026-08-03 | INV-002 | gateOptions énumère le tableau reçu — un id absent vaut `undefined` (falsy par accident) au lieu de `false` (par contrat) | mordante |
| 2026-08-03 | INV-002 | le shim legacy, territoire-only par contrat, s’applique aussi à la fiche — elle hériterait d’options qu’elle n’a jamais eues | mordante |
| 2026-08-03 | INV-003 | un schéma `web.` hardcodé apparaît dans src/ — 0 / [] silencieux sur tenant mdv | mordante |
| 2026-08-03 | INV-004 | le COMPTAGE d’espèces cesse de replier sous-espèce → espèce : double comptage silencieux | mordante |
| 2026-08-03 | INV-004 | l’ATTRIBUTION DE STATUT est repliée sur cd_ref_sp : les statuts LR de sous-espèces se mélangent | mordante |
| 2026-08-03 | INV-005 | une VM aggregate à fallback gracieux entre dans la liste santé-checkée — restart-loop Coolify toutes les 90 s | mordante |
| 2026-08-03 | INV-005 | le fallback gracieux avale TOUTE erreur codée, pas seulement la relation absente — un vrai bug SQL devient un silence | mordante |
| 2026-08-04 | INV-001 | le catch replie sur ON (permissif) au lieu de OFF — le fail-open à l’envers | mordante |
| 2026-08-04 | INV-002 | gateOptions énumère le tableau reçu — un id absent vaut `undefined` (falsy par accident) au lieu de `false` (par contrat) | mordante |
| 2026-08-04 | INV-002 | le shim legacy, territoire-only par contrat, s’applique aussi à la fiche — elle hériterait d’options qu’elle n’a jamais eues | mordante |
| 2026-08-04 | INV-003 | un schéma `web.` hardcodé apparaît dans src/ — 0 / [] silencieux sur tenant mdv | mordante |
| 2026-08-04 | INV-004 | le COMPTAGE d’espèces cesse de replier sous-espèce → espèce : double comptage silencieux | mordante |
| 2026-08-04 | INV-004 | la primitive confond `undefined` et `null` : les genres et familles redeviennent des espèces (+18,4 % sur une base réelle), sans un bruit | mordante |
| 2026-08-04 | INV-004 | un taxon déterminé au genre/à l’ordre redevient FEUILLE de l’arbre des espèces — le nœud auto-référent revient, et l’arbre diverge du KPI | mordante |
| 2026-08-04 | INV-004 | l’ATTRIBUTION DE STATUT est repliée sur cd_ref_sp : les statuts LR de sous-espèces se mélangent | mordante |
| 2026-08-04 | INV-005 | une VM aggregate à fallback gracieux entre dans la liste santé-checkée — restart-loop Coolify toutes les 90 s | mordante |
| 2026-08-04 | INV-005 | le fallback gracieux avale TOUTE erreur codée, pas seulement la relation absente — un vrai bug SQL devient un silence | mordante |
| 2026-08-05 | INV-001 | le catch replie sur ON (permissif) au lieu de OFF — le fail-open à l’envers | mordante |
| 2026-08-05 | INV-002 | gateOptions énumère le tableau reçu — un id absent vaut `undefined` (falsy par accident) au lieu de `false` (par contrat) | mordante |
| 2026-08-05 | INV-002 | le shim legacy, territoire-only par contrat, s’applique aussi à la fiche — elle hériterait d’options qu’elle n’a jamais eues | mordante |
| 2026-08-05 | INV-003 | un schéma `web.` hardcodé apparaît dans src/ — 0 / [] silencieux sur tenant mdv | mordante |
| 2026-08-05 | INV-004 | le COMPTAGE d’espèces cesse de replier sous-espèce → espèce : double comptage silencieux | mordante |
| 2026-08-05 | INV-004 | la primitive confond `undefined` et `null` : les genres et familles redeviennent des espèces (+18,4 % sur une base réelle), sans un bruit | mordante |
| 2026-08-05 | INV-004 | un taxon déterminé au genre/à l’ordre redevient FEUILLE de l’arbre des espèces — le nœud auto-référent revient, et l’arbre diverge du KPI | mordante |
| 2026-08-05 | INV-004 | l’ATTRIBUTION DE STATUT est repliée sur cd_ref_sp : les statuts LR de sous-espèces se mélangent | mordante |
| 2026-08-05 | INV-005 | une VM aggregate à fallback gracieux entre dans la liste santé-checkée — restart-loop Coolify toutes les 90 s | mordante |
| 2026-08-05 | INV-005 | le fallback gracieux avale TOUTE erreur codée, pas seulement la relation absente — un vrai bug SQL devient un silence | mordante |
| 2026-08-06 | INV-001 | le catch replie sur ON (permissif) au lieu de OFF — le fail-open à l’envers | mordante |
| 2026-08-06 | INV-002 | gateOptions énumère le tableau reçu — un id absent vaut `undefined` (falsy par accident) au lieu de `false` (par contrat) | mordante |
| 2026-08-06 | INV-002 | le shim legacy, territoire-only par contrat, s’applique aussi à la fiche — elle hériterait d’options qu’elle n’a jamais eues | mordante |
| 2026-08-06 | INV-003 | un schéma `web.` hardcodé apparaît dans src/ — 0 / [] silencieux sur tenant mdv | mordante |
| 2026-08-06 | INV-004 | le COMPTAGE d’espèces cesse de replier sous-espèce → espèce : double comptage silencieux | mordante |
| 2026-08-06 | INV-004 | la primitive confond `undefined` et `null` : les genres et familles redeviennent des espèces (+18,4 % sur une base réelle), sans un bruit | mordante |
| 2026-08-06 | INV-004 | un taxon déterminé au genre/à l’ordre redevient FEUILLE de l’arbre des espèces — le nœud auto-référent revient, et l’arbre diverge du KPI | mordante |
| 2026-08-06 | INV-004 | l’ATTRIBUTION DE STATUT est repliée sur cd_ref_sp : les statuts LR de sous-espèces se mélangent | table périmée |
| 2026-08-06 | INV-005 | une VM aggregate à fallback gracieux entre dans la liste santé-checkée — restart-loop Coolify toutes les 90 s | mordante |
| 2026-08-06 | INV-005 | le fallback gracieux avale TOUTE erreur codée, pas seulement la relation absente — un vrai bug SQL devient un silence | mordante |
| 2026-08-07 | INV-001 | le catch replie sur ON (permissif) au lieu de OFF — le fail-open à l’envers | mordante |
| 2026-08-07 | INV-002 | gateOptions énumère le tableau reçu — un id absent vaut `undefined` (falsy par accident) au lieu de `false` (par contrat) | mordante |
| 2026-08-07 | INV-002 | le shim legacy, territoire-only par contrat, s’applique aussi à la fiche — elle hériterait d’options qu’elle n’a jamais eues | mordante |
| 2026-08-07 | INV-003 | un schéma `web.` hardcodé apparaît dans src/ — 0 / [] silencieux sur tenant mdv | mordante |
| 2026-08-07 | INV-004 | le COMPTAGE d’espèces cesse de replier sous-espèce → espèce : double comptage silencieux | mordante |
| 2026-08-07 | INV-004 | la primitive confond `undefined` et `null` : les genres et familles redeviennent des espèces (+18,4 % sur une base réelle), sans un bruit | mordante |
| 2026-08-07 | INV-004 | un taxon déterminé au genre/à l’ordre redevient FEUILLE de l’arbre des espèces — le nœud auto-référent revient, et l’arbre diverge du KPI | mordante |
| 2026-08-07 | INV-004 | l’ATTRIBUTION DE STATUT est repliée sur cd_ref_sp : les statuts LR de sous-espèces se mélangent | table périmée |
| 2026-08-07 | INV-005 | une VM aggregate à fallback gracieux entre dans la liste santé-checkée — restart-loop Coolify toutes les 90 s | mordante |
| 2026-08-07 | INV-005 | le fallback gracieux avale TOUTE erreur codée, pas seulement la relation absente — un vrai bug SQL devient un silence | mordante |
| 2026-08-10 | INV-001 | le catch replie sur ON (permissif) au lieu de OFF — le fail-open à l’envers | mordante |
| 2026-08-10 | INV-002 | gateOptions énumère le tableau reçu — un id absent vaut `undefined` (falsy par accident) au lieu de `false` (par contrat) | mordante |
| 2026-08-10 | INV-002 | le shim legacy, territoire-only par contrat, s’applique aussi à la fiche — elle hériterait d’options qu’elle n’a jamais eues | mordante |
| 2026-08-10 | INV-003 | un schéma `web.` hardcodé apparaît dans src/ — 0 / [] silencieux sur tenant mdv | mordante |
| 2026-08-10 | INV-004 | le COMPTAGE d’espèces cesse de replier sous-espèce → espèce : double comptage silencieux | mordante |
| 2026-08-10 | INV-004 | la primitive confond `undefined` et `null` : les genres et familles redeviennent des espèces (+18,4 % sur une base réelle), sans un bruit | mordante |
| 2026-08-10 | INV-004 | un taxon déterminé au genre/à l’ordre redevient FEUILLE de l’arbre des espèces — le nœud auto-référent revient, et l’arbre diverge du KPI | mordante |
| 2026-08-10 | INV-004 | l’ATTRIBUTION DE STATUT est repliée sur cd_ref_sp : les statuts LR de sous-espèces se mélangent | table périmée |
| 2026-08-10 | INV-005 | une VM aggregate à fallback gracieux entre dans la liste santé-checkée — restart-loop Coolify toutes les 90 s | mordante |
| 2026-08-10 | INV-005 | le fallback gracieux avale TOUTE erreur codée, pas seulement la relation absente — un vrai bug SQL devient un silence | mordante |
| 2026-08-17 | INV-001 | le catch replie sur ON (permissif) au lieu de OFF — le fail-open à l’envers | mordante |
| 2026-08-17 | INV-002 | gateOptions énumère le tableau reçu — un id absent vaut `undefined` (falsy par accident) au lieu de `false` (par contrat) | mordante |
| 2026-08-17 | INV-002 | le shim legacy, territoire-only par contrat, s’applique aussi à la fiche — elle hériterait d’options qu’elle n’a jamais eues | mordante |
| 2026-08-17 | INV-003 | un schéma `web.` hardcodé apparaît dans src/ — 0 / [] silencieux sur tenant mdv | mordante |
| 2026-08-17 | INV-004 | le COMPTAGE d’espèces cesse de replier sous-espèce → espèce : double comptage silencieux | mordante |
| 2026-08-17 | INV-004 | la primitive confond `undefined` et `null` : les genres et familles redeviennent des espèces (+18,4 % sur une base réelle), sans un bruit | mordante |
| 2026-08-17 | INV-004 | un taxon déterminé au genre/à l’ordre redevient FEUILLE de l’arbre des espèces — le nœud auto-référent revient, et l’arbre diverge du KPI | mordante |
| 2026-08-17 | INV-004 | l’ATTRIBUTION DE STATUT est repliée sur cd_ref_sp : les statuts LR de sous-espèces se mélangent | table périmée |
| 2026-08-17 | INV-005 | une VM aggregate à fallback gracieux entre dans la liste santé-checkée — restart-loop Coolify toutes les 90 s | mordante |
| 2026-08-17 | INV-005 | le fallback gracieux avale TOUTE erreur codée, pas seulement la relation absente — un vrai bug SQL devient un silence | mordante |
| 2026-08-24 | INV-001 | le catch replie sur ON (permissif) au lieu de OFF — le fail-open à l’envers | mordante |
| 2026-08-24 | INV-002 | gateOptions énumère le tableau reçu — un id absent vaut `undefined` (falsy par accident) au lieu de `false` (par contrat) | mordante |
| 2026-08-24 | INV-002 | le shim legacy, territoire-only par contrat, s’applique aussi à la fiche — elle hériterait d’options qu’elle n’a jamais eues | mordante |
| 2026-08-24 | INV-003 | un schéma `web.` hardcodé apparaît dans src/ — 0 / [] silencieux sur tenant mdv | mordante |
| 2026-08-24 | INV-004 | le COMPTAGE d’espèces cesse de replier sous-espèce → espèce : double comptage silencieux | mordante |
| 2026-08-24 | INV-004 | la primitive confond `undefined` et `null` : les genres et familles redeviennent des espèces (+18,4 % sur une base réelle), sans un bruit | mordante |
| 2026-08-24 | INV-004 | un taxon déterminé au genre/à l’ordre redevient FEUILLE de l’arbre des espèces — le nœud auto-référent revient, et l’arbre diverge du KPI | mordante |
| 2026-08-24 | INV-004 | l’ATTRIBUTION DE STATUT est repliée sur cd_ref_sp : les statuts LR de sous-espèces se mélangent | table périmée |
| 2026-08-24 | INV-005 | une VM aggregate à fallback gracieux entre dans la liste santé-checkée — restart-loop Coolify toutes les 90 s | mordante |
| 2026-08-24 | INV-005 | le fallback gracieux avale TOUTE erreur codée, pas seulement la relation absente — un vrai bug SQL devient un silence | mordante |
| 2026-08-31 | INV-001 | le catch replie sur ON (permissif) au lieu de OFF — le fail-open à l’envers | mordante |
| 2026-08-31 | INV-002 | gateOptions énumère le tableau reçu — un id absent vaut `undefined` (falsy par accident) au lieu de `false` (par contrat) | mordante |
| 2026-08-31 | INV-002 | le shim legacy, territoire-only par contrat, s’applique aussi à la fiche — elle hériterait d’options qu’elle n’a jamais eues | mordante |
| 2026-08-31 | INV-003 | un schéma `web.` hardcodé apparaît dans src/ — 0 / [] silencieux sur tenant mdv | mordante |
| 2026-08-31 | INV-004 | le COMPTAGE d’espèces cesse de replier sous-espèce → espèce : double comptage silencieux | mordante |
| 2026-08-31 | INV-004 | la primitive confond `undefined` et `null` : les genres et familles redeviennent des espèces (+18,4 % sur une base réelle), sans un bruit | mordante |
| 2026-08-31 | INV-004 | un taxon déterminé au genre/à l’ordre redevient FEUILLE de l’arbre des espèces — le nœud auto-référent revient, et l’arbre diverge du KPI | mordante |
| 2026-08-31 | INV-004 | l’ATTRIBUTION DE STATUT est repliée sur cd_ref_sp : les statuts LR de sous-espèces se mélangent | table périmée |
| 2026-08-31 | INV-005 | une VM aggregate à fallback gracieux entre dans la liste santé-checkée — restart-loop Coolify toutes les 90 s | mordante |
| 2026-08-31 | INV-005 | le fallback gracieux avale TOUTE erreur codée, pas seulement la relation absente — un vrai bug SQL devient un silence | mordante |
| 2026-08-31 | INV-004 | l’ATTRIBUTION DE STATUT est repliée sur cd_ref_sp : les statuts LR de sous-espèces se mélangent | mordante |
| 2026-09-04 | INV-001 | le catch replie sur ON (permissif) au lieu de OFF — le fail-open à l’envers | mordante |
| 2026-09-04 | INV-002 | gateOptions énumère le tableau reçu — un id absent vaut `undefined` (falsy par accident) au lieu de `false` (par contrat) | mordante |
| 2026-09-04 | INV-002 | le shim legacy, territoire-only par contrat, s’applique aussi à la fiche — elle hériterait d’options qu’elle n’a jamais eues | mordante |
| 2026-09-04 | INV-003 | un schéma `web.` hardcodé apparaît dans src/ — 0 / [] silencieux sur tenant mdv | mordante |
| 2026-09-04 | INV-004 | le COMPTAGE d’espèces cesse de replier sous-espèce → espèce : double comptage silencieux | mordante |
| 2026-09-04 | INV-004 | la primitive confond `undefined` et `null` : les genres et familles redeviennent des espèces (+18,4 % sur une base réelle), sans un bruit | mordante |
| 2026-09-04 | INV-004 | un taxon déterminé au genre/à l’ordre redevient FEUILLE de l’arbre des espèces — le nœud auto-référent revient, et l’arbre diverge du KPI | mordante |
| 2026-09-04 | INV-004 | l’ATTRIBUTION DE STATUT est repliée sur cd_ref_sp : les statuts LR de sous-espèces se mélangent | mordante |
| 2026-09-04 | INV-005 | une VM aggregate à fallback gracieux entre dans la liste santé-checkée — restart-loop Coolify toutes les 90 s | mordante |
| 2026-09-04 | INV-005 | le fallback gracieux avale TOUTE erreur codée, pas seulement la relation absente — un vrai bug SQL devient un silence | mordante |
| 2026-10-01 | INV-001 | le catch replie sur ON (permissif) au lieu de OFF — le fail-open à l’envers | mordante |
| 2026-10-01 | INV-002 | gateOptions énumère le tableau reçu — un id absent vaut `undefined` (falsy par accident) au lieu de `false` (par contrat) | mordante |
| 2026-10-01 | INV-002 | le shim legacy, territoire-only par contrat, s’applique aussi à la fiche — elle hériterait d’options qu’elle n’a jamais eues | mordante |
| 2026-10-01 | INV-003 | un schéma `web.` hardcodé apparaît dans src/ — 0 / [] silencieux sur tenant mdv | mordante |
| 2026-10-01 | INV-004 | le COMPTAGE d’espèces cesse de replier sous-espèce → espèce : double comptage silencieux | mordante |
| 2026-10-01 | INV-004 | la primitive confond `undefined` et `null` : les genres et familles redeviennent des espèces (+18,4 % sur une base réelle), sans un bruit | mordante |
| 2026-10-01 | INV-004 | un taxon déterminé au genre/à l’ordre redevient FEUILLE de l’arbre des espèces — le nœud auto-référent revient, et l’arbre diverge du KPI | mordante |
| 2026-10-01 | INV-004 | l’ATTRIBUTION DE STATUT est repliée sur cd_ref_sp : les statuts LR de sous-espèces se mélangent | mordante |
| 2026-10-01 | INV-005 | une VM aggregate à fallback gracieux entre dans la liste santé-checkée — restart-loop Coolify toutes les 90 s | mordante |
| 2026-10-01 | INV-005 | le fallback gracieux avale TOUTE erreur codée, pas seulement la relation absente — un vrai bug SQL devient un silence | table périmée |
| 2026-11-02 | INV-001 | le catch replie sur ON (permissif) au lieu de OFF — le fail-open à l’envers | mordante |
| 2026-11-02 | INV-002 | gateOptions énumère le tableau reçu — un id absent vaut `undefined` (falsy par accident) au lieu de `false` (par contrat) | mordante |
| 2026-11-02 | INV-002 | le shim legacy, territoire-only par contrat, s’applique aussi à la fiche — elle hériterait d’options qu’elle n’a jamais eues | mordante |
| 2026-11-02 | INV-003 | un schéma `web.` hardcodé apparaît dans src/ — 0 / [] silencieux sur tenant mdv | mordante |
| 2026-11-02 | INV-004 | le COMPTAGE d’espèces cesse de replier sous-espèce → espèce : double comptage silencieux | mordante |
| 2026-11-02 | INV-004 | la primitive confond `undefined` et `null` : les genres et familles redeviennent des espèces (+18,4 % sur une base réelle), sans un bruit | mordante |
| 2026-11-02 | INV-004 | un taxon déterminé au genre/à l’ordre redevient FEUILLE de l’arbre des espèces — le nœud auto-référent revient, et l’arbre diverge du KPI | mordante |
| 2026-11-02 | INV-004 | l’ATTRIBUTION DE STATUT est repliée sur cd_ref_sp : les statuts LR de sous-espèces se mélangent | mordante |
| 2026-11-02 | INV-005 | une VM aggregate à fallback gracieux entre dans la liste santé-checkée — restart-loop Coolify toutes les 90 s | mordante |
| 2026-11-02 | INV-005 | le fallback gracieux avale TOUTE erreur codée, pas seulement la relation absente — un vrai bug SQL devient un silence | table périmée |
| 2026-11-09 | INV-001 | le catch replie sur ON (permissif) au lieu de OFF — le fail-open à l’envers | mordante |
| 2026-11-09 | INV-002 | gateOptions énumère le tableau reçu — un id absent vaut `undefined` (falsy par accident) au lieu de `false` (par contrat) | mordante |
| 2026-11-09 | INV-002 | le shim legacy, territoire-only par contrat, s’applique aussi à la fiche — elle hériterait d’options qu’elle n’a jamais eues | mordante |
| 2026-11-09 | INV-003 | un schéma `web.` hardcodé apparaît dans src/ — 0 / [] silencieux sur tenant mdv | mordante |
| 2026-11-09 | INV-004 | le COMPTAGE d’espèces cesse de replier sous-espèce → espèce : double comptage silencieux | mordante |
| 2026-11-09 | INV-004 | la primitive confond `undefined` et `null` : les genres et familles redeviennent des espèces (+18,4 % sur une base réelle), sans un bruit | mordante |
| 2026-11-09 | INV-004 | un taxon déterminé au genre/à l’ordre redevient FEUILLE de l’arbre des espèces — le nœud auto-référent revient, et l’arbre diverge du KPI | mordante |
| 2026-11-09 | INV-004 | l’ATTRIBUTION DE STATUT est repliée sur cd_ref_sp : les statuts LR de sous-espèces se mélangent | mordante |
| 2026-11-09 | INV-005 | une VM aggregate à fallback gracieux entre dans la liste santé-checkée — restart-loop Coolify toutes les 90 s | mordante |
| 2026-11-09 | INV-005 | le fallback gracieux avale TOUTE erreur codée, pas seulement la relation absente — un vrai bug SQL devient un silence | table périmée |
| 2026-11-16 | INV-001 | le catch replie sur ON (permissif) au lieu de OFF — le fail-open à l’envers | mordante |
| 2026-11-16 | INV-002 | gateOptions énumère le tableau reçu — un id absent vaut `undefined` (falsy par accident) au lieu de `false` (par contrat) | mordante |
| 2026-11-16 | INV-002 | le shim legacy, territoire-only par contrat, s’applique aussi à la fiche — elle hériterait d’options qu’elle n’a jamais eues | mordante |
| 2026-11-16 | INV-003 | un schéma `web.` hardcodé apparaît dans src/ — 0 / [] silencieux sur tenant mdv | mordante |
| 2026-11-16 | INV-004 | le COMPTAGE d’espèces cesse de replier sous-espèce → espèce : double comptage silencieux | mordante |
| 2026-11-16 | INV-004 | la primitive confond `undefined` et `null` : les genres et familles redeviennent des espèces (+18,4 % sur une base réelle), sans un bruit | mordante |
| 2026-11-16 | INV-004 | un taxon déterminé au genre/à l’ordre redevient FEUILLE de l’arbre des espèces — le nœud auto-référent revient, et l’arbre diverge du KPI | mordante |
| 2026-11-16 | INV-004 | l’ATTRIBUTION DE STATUT est repliée sur cd_ref_sp : les statuts LR de sous-espèces se mélangent | mordante |
| 2026-11-16 | INV-005 | une VM aggregate à fallback gracieux entre dans la liste santé-checkée — restart-loop Coolify toutes les 90 s | mordante |
| 2026-11-16 | INV-005 | le fallback gracieux avale TOUTE erreur codée, pas seulement la relation absente — un vrai bug SQL devient un silence | table périmée |
| 2026-11-23 | INV-001 | le catch replie sur ON (permissif) au lieu de OFF — le fail-open à l’envers | mordante |
| 2026-11-23 | INV-002 | gateOptions énumère le tableau reçu — un id absent vaut `undefined` (falsy par accident) au lieu de `false` (par contrat) | mordante |
| 2026-11-23 | INV-002 | le shim legacy, territoire-only par contrat, s’applique aussi à la fiche — elle hériterait d’options qu’elle n’a jamais eues | mordante |
| 2026-11-23 | INV-003 | un schéma `web.` hardcodé apparaît dans src/ — 0 / [] silencieux sur tenant mdv | mordante |
| 2026-11-23 | INV-004 | le COMPTAGE d’espèces cesse de replier sous-espèce → espèce : double comptage silencieux | mordante |
| 2026-11-23 | INV-004 | la primitive confond `undefined` et `null` : les genres et familles redeviennent des espèces (+18,4 % sur une base réelle), sans un bruit | mordante |
| 2026-11-23 | INV-004 | un taxon déterminé au genre/à l’ordre redevient FEUILLE de l’arbre des espèces — le nœud auto-référent revient, et l’arbre diverge du KPI | mordante |
| 2026-11-23 | INV-004 | l’ATTRIBUTION DE STATUT est repliée sur cd_ref_sp : les statuts LR de sous-espèces se mélangent | mordante |
| 2026-11-23 | INV-005 | une VM aggregate à fallback gracieux entre dans la liste santé-checkée — restart-loop Coolify toutes les 90 s | mordante |
| 2026-11-23 | INV-005 | le fallback gracieux avale TOUTE erreur codée, pas seulement la relation absente — un vrai bug SQL devient un silence | table périmée |
| 2026-11-26 | INV-001 | le catch replie sur ON (permissif) au lieu de OFF — le fail-open à l’envers | mordante |
| 2026-11-26 | INV-002 | gateOptions énumère le tableau reçu — un id absent vaut `undefined` (falsy par accident) au lieu de `false` (par contrat) | mordante |
| 2026-11-26 | INV-002 | le shim legacy, territoire-only par contrat, s’applique aussi à la fiche — elle hériterait d’options qu’elle n’a jamais eues | mordante |
| 2026-11-26 | INV-003 | un schéma `web.` hardcodé apparaît dans src/ — 0 / [] silencieux sur tenant mdv | mordante |
| 2026-11-26 | INV-004 | le COMPTAGE d’espèces cesse de replier sous-espèce → espèce : double comptage silencieux | mordante |
| 2026-11-26 | INV-004 | la primitive confond `undefined` et `null` : les genres et familles redeviennent des espèces (+18,4 % sur une base réelle), sans un bruit | mordante |
| 2026-11-26 | INV-004 | un taxon déterminé au genre/à l’ordre redevient FEUILLE de l’arbre des espèces — le nœud auto-référent revient, et l’arbre diverge du KPI | mordante |
| 2026-11-26 | INV-004 | l’ATTRIBUTION DE STATUT est repliée sur cd_ref_sp : les statuts LR de sous-espèces se mélangent | mordante |
| 2026-11-26 | INV-005 | une VM aggregate à fallback gracieux entre dans la liste santé-checkée — restart-loop Coolify toutes les 90 s | mordante |
| 2026-11-26 | INV-005 | le fallback gracieux avale TOUTE erreur codée, pas seulement la relation absente — un vrai bug SQL devient un silence | table périmée |
| 2026-11-27 | INV-001 | le catch replie sur ON (permissif) au lieu de OFF — le fail-open à l’envers | mordante |
| 2026-11-27 | INV-002 | gateOptions énumère le tableau reçu — un id absent vaut `undefined` (falsy par accident) au lieu de `false` (par contrat) | mordante |
| 2026-11-27 | INV-002 | le shim legacy, territoire-only par contrat, s’applique aussi à la fiche — elle hériterait d’options qu’elle n’a jamais eues | mordante |
| 2026-11-27 | INV-003 | un schéma `web.` hardcodé apparaît dans src/ — 0 / [] silencieux sur tenant mdv | mordante |
| 2026-11-27 | INV-004 | le COMPTAGE d’espèces cesse de replier sous-espèce → espèce : double comptage silencieux | mordante |
| 2026-11-27 | INV-004 | la primitive confond `undefined` et `null` : les genres et familles redeviennent des espèces (+18,4 % sur une base réelle), sans un bruit | mordante |
| 2026-11-27 | INV-004 | un taxon déterminé au genre/à l’ordre redevient FEUILLE de l’arbre des espèces — le nœud auto-référent revient, et l’arbre diverge du KPI | mordante |
| 2026-11-27 | INV-004 | l’ATTRIBUTION DE STATUT est repliée sur cd_ref_sp : les statuts LR de sous-espèces se mélangent | mordante |
| 2026-11-27 | INV-005 | une VM aggregate à fallback gracieux entre dans la liste santé-checkée — restart-loop Coolify toutes les 90 s | mordante |
| 2026-11-27 | INV-005 | le fallback gracieux avale TOUTE erreur codée, pas seulement la relation absente — un vrai bug SQL devient un silence | table périmée |
| 2026-11-30 | INV-001 | le catch replie sur ON (permissif) au lieu de OFF — le fail-open à l’envers | mordante |
| 2026-11-30 | INV-002 | gateOptions énumère le tableau reçu — un id absent vaut `undefined` (falsy par accident) au lieu de `false` (par contrat) | mordante |
| 2026-11-30 | INV-002 | le shim legacy, territoire-only par contrat, s’applique aussi à la fiche — elle hériterait d’options qu’elle n’a jamais eues | mordante |
| 2026-11-30 | INV-003 | un schéma `web.` hardcodé apparaît dans src/ — 0 / [] silencieux sur tenant mdv | mordante |
| 2026-11-30 | INV-004 | le COMPTAGE d’espèces cesse de replier sous-espèce → espèce : double comptage silencieux | mordante |
| 2026-11-30 | INV-004 | la primitive confond `undefined` et `null` : les genres et familles redeviennent des espèces (+18,4 % sur une base réelle), sans un bruit | mordante |
| 2026-11-30 | INV-004 | un taxon déterminé au genre/à l’ordre redevient FEUILLE de l’arbre des espèces — le nœud auto-référent revient, et l’arbre diverge du KPI | mordante |
| 2026-11-30 | INV-004 | l’ATTRIBUTION DE STATUT est repliée sur cd_ref_sp : les statuts LR de sous-espèces se mélangent | mordante |
| 2026-11-30 | INV-005 | une VM aggregate à fallback gracieux entre dans la liste santé-checkée — restart-loop Coolify toutes les 90 s | mordante |
| 2026-11-30 | INV-005 | le fallback gracieux avale TOUTE erreur codée, pas seulement la relation absente — un vrai bug SQL devient un silence | table périmée |
| 2026-12-07 | INV-001 | le catch replie sur ON (permissif) au lieu de OFF — le fail-open à l’envers | mordante |
| 2026-12-07 | INV-002 | gateOptions énumère le tableau reçu — un id absent vaut `undefined` (falsy par accident) au lieu de `false` (par contrat) | mordante |
| 2026-12-07 | INV-002 | le shim legacy, territoire-only par contrat, s’applique aussi à la fiche — elle hériterait d’options qu’elle n’a jamais eues | mordante |
| 2026-12-07 | INV-003 | un schéma `web.` hardcodé apparaît dans src/ — 0 / [] silencieux sur tenant mdv | mordante |
| 2026-12-07 | INV-004 | le COMPTAGE d’espèces cesse de replier sous-espèce → espèce : double comptage silencieux | mordante |
| 2026-12-07 | INV-004 | la primitive confond `undefined` et `null` : les genres et familles redeviennent des espèces (+18,4 % sur une base réelle), sans un bruit | mordante |
| 2026-12-07 | INV-004 | un taxon déterminé au genre/à l’ordre redevient FEUILLE de l’arbre des espèces — le nœud auto-référent revient, et l’arbre diverge du KPI | mordante |
| 2026-12-07 | INV-004 | l’ATTRIBUTION DE STATUT est repliée sur cd_ref_sp : les statuts LR de sous-espèces se mélangent | mordante |
| 2026-12-07 | INV-005 | une VM aggregate à fallback gracieux entre dans la liste santé-checkée — restart-loop Coolify toutes les 90 s | mordante |
| 2026-12-07 | INV-005 | le fallback gracieux avale TOUTE erreur codée, pas seulement la relation absente — un vrai bug SQL devient un silence | table périmée |
| 2026-12-09 | INV-001 | le catch replie sur ON (permissif) au lieu de OFF — le fail-open à l’envers | mordante |
| 2026-12-09 | INV-002 | gateOptions énumère le tableau reçu — un id absent vaut `undefined` (falsy par accident) au lieu de `false` (par contrat) | mordante |
| 2026-12-09 | INV-002 | le shim legacy, territoire-only par contrat, s’applique aussi à la fiche — elle hériterait d’options qu’elle n’a jamais eues | mordante |
| 2026-12-09 | INV-003 | un schéma `web.` hardcodé apparaît dans src/ — 0 / [] silencieux sur tenant mdv | mordante |
| 2026-12-09 | INV-004 | le COMPTAGE d’espèces cesse de replier sous-espèce → espèce : double comptage silencieux | mordante |
| 2026-12-09 | INV-004 | la primitive confond `undefined` et `null` : les genres et familles redeviennent des espèces (+18,4 % sur une base réelle), sans un bruit | mordante |
| 2026-12-09 | INV-004 | un taxon déterminé au genre/à l’ordre redevient FEUILLE de l’arbre des espèces — le nœud auto-référent revient, et l’arbre diverge du KPI | mordante |
| 2026-12-09 | INV-004 | l’ATTRIBUTION DE STATUT est repliée sur cd_ref_sp : les statuts LR de sous-espèces se mélangent | mordante |
| 2026-12-09 | INV-005 | une VM aggregate à fallback gracieux entre dans la liste santé-checkée — restart-loop Coolify toutes les 90 s | mordante |
| 2026-12-09 | INV-005 | le fallback gracieux avale TOUTE erreur codée, pas seulement la relation absente — un vrai bug SQL devient un silence | table périmée |
| 2026-12-11 | INV-001 | le catch replie sur ON (permissif) au lieu de OFF — le fail-open à l’envers | mordante |
| 2026-12-11 | INV-002 | gateOptions énumère le tableau reçu — un id absent vaut `undefined` (falsy par accident) au lieu de `false` (par contrat) | mordante |
| 2026-12-11 | INV-002 | le shim legacy, territoire-only par contrat, s’applique aussi à la fiche — elle hériterait d’options qu’elle n’a jamais eues | mordante |
| 2026-12-11 | INV-003 | un schéma `web.` hardcodé apparaît dans src/ — 0 / [] silencieux sur tenant mdv | mordante |
| 2026-12-11 | INV-004 | le COMPTAGE d’espèces cesse de replier sous-espèce → espèce : double comptage silencieux | mordante |
| 2026-12-11 | INV-004 | la primitive confond `undefined` et `null` : les genres et familles redeviennent des espèces (+18,4 % sur une base réelle), sans un bruit | mordante |
| 2026-12-11 | INV-004 | un taxon déterminé au genre/à l’ordre redevient FEUILLE de l’arbre des espèces — le nœud auto-référent revient, et l’arbre diverge du KPI | mordante |
| 2026-12-11 | INV-004 | l’ATTRIBUTION DE STATUT est repliée sur cd_ref_sp : les statuts LR de sous-espèces se mélangent | mordante |
| 2026-12-11 | INV-005 | une VM aggregate à fallback gracieux entre dans la liste santé-checkée — restart-loop Coolify toutes les 90 s | mordante |
| 2026-12-11 | INV-005 | le fallback gracieux avale TOUTE erreur codée, pas seulement la relation absente — un vrai bug SQL devient un silence | table périmée |
| 2026-12-12 | INV-001 | le catch replie sur ON (permissif) au lieu de OFF — le fail-open à l’envers | mordante |
| 2026-12-12 | INV-002 | gateOptions énumère le tableau reçu — un id absent vaut `undefined` (falsy par accident) au lieu de `false` (par contrat) | mordante |
| 2026-12-12 | INV-002 | le shim legacy, territoire-only par contrat, s’applique aussi à la fiche — elle hériterait d’options qu’elle n’a jamais eues | mordante |
| 2026-12-12 | INV-003 | un schéma `web.` hardcodé apparaît dans src/ — 0 / [] silencieux sur tenant mdv | mordante |
| 2026-12-12 | INV-004 | le COMPTAGE d’espèces cesse de replier sous-espèce → espèce : double comptage silencieux | mordante |
| 2026-12-12 | INV-004 | la primitive confond `undefined` et `null` : les genres et familles redeviennent des espèces (+18,4 % sur une base réelle), sans un bruit | mordante |
| 2026-12-12 | INV-004 | un taxon déterminé au genre/à l’ordre redevient FEUILLE de l’arbre des espèces — le nœud auto-référent revient, et l’arbre diverge du KPI | mordante |
| 2026-12-12 | INV-004 | l’ATTRIBUTION DE STATUT est repliée sur cd_ref_sp : les statuts LR de sous-espèces se mélangent | mordante |
| 2026-12-12 | INV-005 | une VM aggregate à fallback gracieux entre dans la liste santé-checkée — restart-loop Coolify toutes les 90 s | mordante |
| 2026-12-12 | INV-005 | le fallback gracieux avale TOUTE erreur codée, pas seulement la relation absente — un vrai bug SQL devient un silence | table périmée |
