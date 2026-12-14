# Région de référence de l'instance (`region_ref`)

> Les méta-patrons communs à toutes les clés sont écrits une fois dans [l'anatomie d'une clé `admin_config`](README.md). Cette page dit ce que la clé a de propre. Origine de la doc : story `backlog-lr-regionale-noms-de-lieux` (2026-10-07), qui a trouvé la clé lue partout, écrite nulle part et documentée nulle part.

Quelle **Liste rouge régionale** l'observatoire tient pour la sienne. Clé `admin_config['region_ref'] = { cd_sig: string[] }`, les codes `cd_sig` de `taxonomie.v_bdc_status` (`INSEER32` pour Hauts-de-France). Réglée depuis Espèces › Page Espèces (`/admin/especes`), carte « Listes rouges », sous la Liste rouge privilégiée.

```jsonc
{ "cd_sig": ["INSEER32"] }
```

## Ce que la clé déplace

Une LRR dont le `cd_sig` est réglé ici est **régionale courante** (`porteeLr` rend `'regionale-courante'`). Toute autre LRR est **régionale autre**. Cette seule distinction se propage :

- **le filtre Liste rouge de la page Espèces** : la portée régionale n'est proposée que si le catalogue sert au moins une région courante (`porteesLrOffertes`). Sans région de référence, l'interrupteur `lr_regionale` de `filters_config_arbre` n'a **aucun effet** et l'écran admin le dit à côté de l'interrupteur ;
- **le verdict Liste rouge** (`classifyStatuts`, INV-007) : une LRR courante passe devant une LRR d'une autre région. La nationale garde la priorité 0 (`PRIORITE_SELECTION_PORTEE`), donc **aucun badge d'espèce à LRN ne bouge**. Mesuré sur une base des Hauts-de-France le 2026-10-07 : 1 222 taxons ont une LRR `INSEER32` sans LRN ; 37 espèces sans LRN ont des codes 22 et 32 divergents et leur badge peut changer, leur appartenance à la liste patrimoniale aussi ;
- **la fiche** : « Régionale (autre région) » devient « Régionale » pour la région courante.

⚠️ Filtrer sur la régionale ne fait pas d'elle la liste qui **compte** (tri, compteurs, badge) : c'est `statuts_config.carte.liste_preferee` (décision D-LR1). L'écran le signale en une phrase et propose, quand la liste privilégiée est une LRR, d'en faire la région de référence d'un clic (story `backlog-admin-30`, réglage croisé proposé, jamais imposé).

## Résolveur et lecteurs

- **Résolveurs** : [`src/lib/regionRef.ts`](../../src/lib/regionRef.ts). `regionRefDepuisConfig(config.region_ref)` normalise une configuration déjà lue (rognée, majuscules, non-textes écartés) ; `getRegionRefCdSig()` lit la configuration effective de la requête (preview compris), mémoïsée par requête (`cache()` React).
- **Lecteurs** : la route du catalogue `/api/especes/catalogue` (filtre régional, pastille, noms de lieux), les routes de la fiche espèce (`/api/especes/[cd_ref]/stats`) et de la fiche taxon (`/api/taxons/[rang]/[cd_ref]/{statuts,stats,structure,especes}`), les observations filtrables (`observationsFiltrablesService.ts`), les pages territoire, leur comparaison et l'embed (`regionRefDepuisConfig`, passée au client).
- **Noms de lieux** : la route du catalogue joint au payload (`pl`) le nom de chaque portée servie, lu dans `taxonomie.bdc_statut_text.lb_adm_tr` (« Hauts-de-France », « France métropolitaine », « Europe », « Monde »). Ni `v_bdc_status` ni `bdc_statut` ne portent ce nom. Sans nom sûr (deux noms pour une portée, base sans `bdc_statut_text`, ancienne entrée de cache), le libellé générique (« Régionale », « Nationale ») ; une région sans nom s'écrit « Région 32 ». ⛔ Le code `INSEER…` ne s'affiche jamais sur le site public. Module pur : [`src/lib/especes/libellesPorteesLr.ts`](../../src/lib/especes/libellesPorteesLr.ts).

## Défaut, repli, écriture

- ⚠️ **Défaut `{ cd_sig: [] }`, délibéré** (`DEFAULT_ADMIN_CONFIG`) : jamais une région devinée. Ni depuis les observations (territoires à cheval : un territoire franco-belge, un lot importé qui déborde du territoire), ni depuis `ref_geo`. Sans réglage, toute LRR est « autre région » et le filtre régional n'est pas proposé.
- **Repli** (`getRegionRefCdSig`) : base illisible ⇒ `[]`, le statu quo du défaut. Le signal de rendu dynamique de Next n'est pas avalé.
- **Écriture** : par la carte « Listes rouges », qui porte aussi la Liste rouge privilégiée (brouillon, barre d'enregistrement, version ; les deux clés partent dans le même lot). La carte propose une liste déroulante de toutes les LRR que TaxRef porte, rangées en « Régions » puis « Anciennes régions » d'après le niveau lu en base, avec nom et nombre de taxons évalués dans TaxRef. Seules les LRR que la base a activées se choisissent (`getRegionsLrPresentes`, [`src/lib/regionRefInventaire.ts`](../../src/lib/regionRefInventaire.ts)) ; les autres (`getRegionsLrNonActivees`) sont grisées, avec une phrase qui renvoie l'admin vers la personne qui administre la base GeoNature : une LRR non activée n'a aucune ligne dans `taxonomie.v_bdc_status`, la vue que lit tout le site, la choisir ne changerait rien. Les outre-mer n'y figurent pas : leurs Listes rouges sont des `LRN` par territoire, pas des LRR. Un choix, une région : deux régions courantes exigeraient une règle de priorité entre elles qui n'existe pas (INV-007). Un réglage posé hors de l'écran avec plusieurs codes s'affiche et le choix suivant le remplace.
- ⚠️ **L'écriture refuse un code qui n'est pas une LRR de la base** (`preparerSection`, contrôle en transaction ; base illisible ⇒ refus, la garde est bruyante). Un réglage déjà en base et devenu orphelin n'est jamais nettoyé : l'écran le montre.
- **Whitelists** : dans `ALLOWED_API_KEYS` (écriture, depuis la story) **et** `PUBLIC_CONFIG_KEYS` (lecture). Schéma `regionRefSchema` (`{ cd_sig: string[≤32] [≤64] }`).
- **Prévisualisable** (`previewAdminConfigSchema`) : la route du catalogue ne lit ni n'écrit son cache partagé sous preview (`requetePorteUnPreview`) et sert `private, no-store`.

## Fraîcheur : ⛔ une écriture SQL ne suffit pas

La configuration est lue par `getAdminConfigCached`, un `unstable_cache` **sans durée**, purgé seulement par une écriture de l'admin (`revalidateTag('admin-config', { expire: 0 })`). Après un `INSERT` en `psql`, rien ne change à l'écran : enregistrer n'importe quelle section de l'admin de l'instance, ou redéployer. Chaque instance a son propre cache. Constaté sur une instance en service le 2026-10-07.

Ensuite, la clé du cache du catalogue (qui contient la région et la Liste rouge privilégiée) change et le catalogue est recalculé. Un enregistrement par l'écran revalide aussi le tag du catalogue (`invaliderApresEcriture`). La route répond `Cache-Control: public, max-age=3600` : un navigateur garde l'ancien catalogue jusqu'à une heure. Vérifier par `curl`, pas dans l'onglet déjà ouvert :

```bash
curl -sL https://<instance>/api/especes/catalogue/ -o catalogue.json
# lignes dont la Liste rouge par portée (position 13) porte une régionale (4ᵉ membre)
python3 -c "import json;e=json.load(open('catalogue.json'))['e'];print(sum(1 for x in e if len(x)>13 and x[13] and len(x[13])>3 and x[13][3]))"
```

## Au provisioning

À l'installation, la région se choisit avec le gestionnaire, dans l'écran Espèces › Page Espèces ([guide d'installation, étape 16](../installation.md#16-lancer-lapplication)). L'inventaire de l'écran lit `taxonomie.bdc_statut_text` et trois autres tables de statuts, que la matrice des droits donne en lecture au compte de l'application. Une installation dont ce compte ne les lit pas (droits posés avant la 0.2.0) voit l'écran dire qu'aucune région n'est lisible et `42501` au journal : rejouer les droits de la matrice. `region_ref` est une **clé de table admin, pas une VM** : jamais dans `HEALTH_EXPECTED_VMS`. La branche configurée n'est pas couvrable en E2E (serveur Playwright sans base) : la preuve est unitaire.
