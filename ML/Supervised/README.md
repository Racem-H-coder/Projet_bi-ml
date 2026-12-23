# Apprentissage supervisé — Road Safety

Ce dossier constitue l'espace collaboratif consacré aux travaux d'apprentissage supervisé du projet. Il organise les futures contributions par **domaine métier** puis par **type de problème**, sans déplacer ni modifier les notebooks historiques conservés dans `ML/All/` et `ML/new data/`.

Les sous-dossiers sans contribution contiennent uniquement un fichier `.gitkeep`. La partie Driver est désormais alimentée par six notebooks de **Rana Miled** ; ses deux `.gitkeep` ont donc été retirés. La présence d'un dossier dans les autres domaines ne signifie pas encore qu'un modèle ou un résultat y a été livré.

## Organisation

```text
Supervised/
├── Driver/
│   ├── Classification/
│   │   ├── 01b_Data_Preparation_Classification.ipynb
│   │   ├── 01c_Data_Preparation_Driving_Behavior.ipynb
│   │   ├── 03_Binary_Classification_Driving_Behavior.ipynb
│   │   └── 04_Multiclass_Classification.ipynb
│   └── Regression/
│       ├── 01a_Data_Preparation_Regression.ipynb
│       └── 02_Regression.ipynb
├── Vehicle/
│   ├── Classification/
│   └── Regression/
├── Collision/
│   ├── Classification/
│   └── Regression/
├── Casualty/
│   ├── Classification/
│   └── Regression/
├── Chicago/
│   ├── Classification/
│   └── Regression/
└── Metro/
    ├── Classification/
    └── Regression/
```

## Objectifs par domaine

Les objectifs ci-dessous correspondent aux cibles déjà observées dans les notebooks et cartes de modèles du dépôt. Une nouvelle contribution peut proposer une autre cible, à condition de la justifier et de la documenter explicitement.

| Domaine | Objectif de classification observé | Objectif de régression observé |
|---|---|---|
| Driver | Historique VIGIE : jeune conducteur ; nouveaux notebooks : occurrence de sinistre, conduite agressive et gravité du sinistre | Historique VIGIE : âge du conducteur ; nouveaux notebooks : prime annuelle d'assurance |
| Vehicle | Détecter une sortie de chaussée | Estimer l'âge du véhicule |
| Collision | Détecter une collision grave ou mortelle | Estimer le nombre de victimes |
| Casualty | Détecter une victime KSI | Estimer l'âge de la victime |
| Chicago | Détecter un accident avec blessé | Estimer le nombre total de blessés |
| Metro | Classer la charge de trafic | Estimer le volume de trafic |

## Classification et régression

La **classification** prédit une catégorie discrète : oui/non, grave/non grave ou classe de trafic faible/moyenne/forte. Son évaluation peut utiliser la précision, le rappel, le F1-score, la matrice de confusion, PR-AUC ou ROC-AUC selon le nombre de classes et leur équilibre.

La **régression** prédit une valeur numérique : âge, nombre de victimes ou volume de trafic. Son évaluation peut utiliser MAE, RMSE, R² et l'analyse des résidus. Pour les comptages, une formulation ou une perte adaptée, comme Poisson, peut être pertinente.

La métrique principale doit être choisie avant la comparaison des modèles et justifiée en fonction du besoin métier. Un résultat d'entraînement ne doit pas être présenté comme une performance de production.

## Contribution Driver — Rana Miled

Les six notebooks Driver ont été analysés sans modification. Ils sont tous au format Jupyter `nbformat 4.5`, entièrement exécutés, sans sortie d'erreur et sans identifiant de cellule dupliqué.

| Notebook | Rôle | Cible | Algorithmes ou traitements principaux |
|---|---|---|---|
| `Classification/01b_Data_Preparation_Classification.ipynb` | Préparation de deux scénarios d'assurance | `insurance_claim` puis `insurance_claim_severity` | Nettoyage, encodage, transformations logarithmiques, split stratifié, imputation, sélection par corrélation/ANOVA, standardisation, PCA exploratoire |
| `Classification/01c_Data_Preparation_Driving_Behavior.ipynb` | Préparation du comportement de conduite | `aggressive_driving` | Split groupé par conducteur, standardisation, ANOVA, information mutuelle, RFE, filtrage de corrélations et PCA |
| `Classification/03_Binary_Classification_Driving_Behavior.ipynb` | Classification binaire Normal/Agressif | `aggressive_driving` | KNN, régression logistique, SVM, arbre de décision, Random Forest, AdaBoost et XGBoost |
| `Classification/04_Multiclass_Classification.ipynb` | Classification de la gravité financière d'un sinistre | `insurance_claim_severity` | KNN, régression logistique, SVM, arbre de décision, Random Forest, AdaBoost et XGBoost |
| `Regression/01a_Data_Preparation_Regression.ipynb` | Préparation de la régression d'assurance | `annual_insurance_premium_gbp` | Nettoyage, encodage, transformations logarithmiques, split, imputation, sélection par corrélation et standardisation |
| `Regression/02_Regression.ipynb` | Estimation de la prime annuelle | `annual_insurance_premium_gbp` | Régressions linéaire et polynomiale, Ridge, Lasso, ElasticNet, arbre, Random Forest, AdaBoost et XGBoost |

### Résultats disponibles

| Tâche | Sélection du notebook | Métriques exécutées |
|---|---|---|
| Conduite agressive | Random Forest, choisi par F1 moyen sur cinq plis groupés par conducteur | F1 CV 0,8148 ; accuracy test 0,8033 ; précision test 0,8000 ; rappel test 0,6667 ; F1 test 0,7273 ; ROC-AUC test 0,8660 |
| Gravité du sinistre | XGBoost, choisi par F1 macro moyen | Tableau exécuté : F1 macro CV 0,7886 ; accuracy test 0,7912 ; F1 macro test 0,7914 ; ROC-AUC OvR test 0,9227 |
| Prime annuelle | ElasticNet, choisi sur le R² de validation | R² validation 0,8245 ; R² test 0,8278 ; MAE 79,36 GBP ; RMSE 102,52 GBP ; R² CV 0,8206 |

Le notebook multiclasse contient une divergence interne : sa conclusion narrative indique F1 CV 0,7907, accuracy test 0,7917, F1 test 0,7919 et ROC-AUC 0,9229, alors que le dernier tableau exécuté affiche respectivement 0,7886, 0,7912, 0,7914 et 0,9227. Les valeurs du tableau exécuté sont retenues ici, mais une réexécution contrôlée est nécessaire avant de publier une valeur officielle.

La cible `insurance_claim` est préparée par `01b_Data_Preparation_Classification.ipynb`, mais aucun notebook d'entraînement binaire correspondant n'est encore présent dans ce dossier.

## Data Source and Methodology

- La classification de conduite cite **UAH-DriveSet**. Les observations sont des fenêtres de 60 secondes, regroupées par trajet et conducteur ; cinq conducteurs servent à l'entraînement/validation et `D3` au test. La licence et la procédure de construction du CSV dérivé ne sont pas consignées dans ce dépôt.
- `driver_insurance.csv` et `collision_claims.csv` sont décrits dans les notebooks comme des jeux ou scénarios de cours. Les fichiers bruts ne sont pas versionnés et leur provenance externe détaillée n'est pas fournie.
- Les transformations sont apprises sur les partitions d'entraînement. Le notebook de conduite réapplique en outre standardisation et sélection de variables à l'intérieur des plis de validation.
- Les résultats de conduite reposent sur seulement six conducteurs et un unique conducteur de test. Les résultats d'assurance restent des expérimentations pédagogiques ; aucun de ces trois modèles n'est actuellement servi par l'API VIGIE.

Les notebooks de préparation renvoient vers `../README.md#data-source-and-methodology`. Depuis les dossiers `Classification/` et `Regression/`, ce lien désigne un fichier `ML/Supervised/Driver/README.md` qui n'existe pas. La méthodologie est documentée ici, mais le lien interne aux notebooks reste à corriger lors d'une future modification autorisée des notebooks.

## Intégrité et versionnabilité

L'audit des cellules, sources et sorties n'a trouvé ni clé d'API, mot de passe, jeton, clé privée, adresse électronique, numéro de téléphone, nom, adresse postale ou identifiant administratif direct. Les sorties montrent seulement des identifiants pseudonymisés comme `driver_id` et `claim_id`, des tableaux agrégés et des graphiques. Aucun CSV brut n'est incorporé au dépôt.

Les notebooks sont versionnables : chaque fichier est inférieur à 1,1 Mo et les six fichiers représentent environ 4,5 Mo. Quelques réserves non bloquantes sont documentées :

- une sortie Pandas de `01c_Data_Preparation_Driving_Behavior.ipynb` conserve un chemin temporaire Windows contenant le nom du compte local ; ce n'est pas un secret exploitable, mais c'est une métadonnée locale à nettoyer lors d'une future réexécution ;
- le noyau enregistré, `road_safety_finaaaaaal (3.13.15)`, est propre à l'environnement de l'auteure ;
- `03_Binary_Classification_Driving_Behavior.ipynb` a une cellule réexécutée hors ordre (`27` avant `23-26`), ce qui duplique les sept lignes de modèles dans une sortie intermédiaire ; la synthèse finale reste cohérente, mais un « Restart & Run All » est recommandé ;
- XGBoost est importé par les notebooks d'entraînement, mais n'est pas déclaré dans `ML/new data/requirements.txt` ; il est seulement présent dans les dépendances des pipelines VIGIE ;
- les fichiers de données nécessaires ne sont pas versionnés ; les notebooks utilisent des chemins relatifs `../data`, `data` ou `prepared` ;
- la divergence de métriques du notebook multiclasse doit être réconciliée.

## Convention de nommage

Les notebooks Driver utilisent un préfixe numérique qui matérialise leur ordre d'exécution :

- `01a_Data_Preparation_Regression.ipynb` → `02_Regression.ipynb` ;
- `01b_Data_Preparation_Classification.ipynb` → `04_Multiclass_Classification.ipynb` ;
- `01c_Data_Preparation_Driving_Behavior.ipynb` → `03_Binary_Classification_Driving_Behavior.ipynb`.

Pour une nouvelle contribution indépendante, utiliser des noms courts et descriptifs en `snake_case` :

- `classification_<domaine>.ipynb` ;
- `regression_<domaine>.ipynb` ;
- si plusieurs variantes sont nécessaires : `classification_<domaine>_<objectif>.ipynb` ou un suffixe de version explicite comme `_v2` ;
- conserver le domaine en minuscules dans le nom de fichier, même si le dossier commence par une majuscule.

Exemples : `classification_collision.ipynb`, `regression_vehicle_age.ipynb`, `classification_metro_traffic_load.ipynb`.

Éviter les noms génériques tels que `test.ipynb`, `final.ipynb`, `new.ipynb` ou `copie.ipynb`.

## Ajouter un notebook

1. Choisir le domaine et le dossier `Classification/` ou `Regression/` correspondant.
2. Vérifier qu'aucun autre contributeur ne travaille sur le même nom de fichier.
3. Créer le notebook sans modifier les notebooks historiques. Si le dossier reçoit son premier fichier réel, supprimer uniquement son `.gitkeep`, devenu inutile.
4. Utiliser des chemins relatifs ou des variables de configuration. Ne pas conserver de chemin personnel absolu.
5. Documenter au minimum :
   - la source, la période et la granularité des données ;
   - la définition exacte de la cible ;
   - les règles de nettoyage et de feature engineering ;
   - le découpage entraînement/validation/test et la graine aléatoire ;
   - la gestion du déséquilibre ou des valeurs manquantes ;
   - le modèle de référence, les modèles comparés et les hyperparamètres ;
   - les métriques et leurs limites d'interprétation ;
   - les versions de dépendances nécessaires.
6. Ne pas versionner de CSV, secrets, `.env`, données personnelles ou artefacts volumineux sans validation de l'équipe.
7. Exécuter le notebook de bout en bout, vérifier l'absence d'erreur stockée et supprimer toute sortie sensible.
8. Mettre à jour le tableau de suivi ci-dessous uniquement avec des informations vérifiables.
9. Ajouter les fichiers explicitement avec Git ; ne pas utiliser `git add .`.

## Suivi des contributions

| Domaine | Responsable | Classification | Régression | Statut |
|---|---|---|---|---|
| Driver | Rana Miled | 4 notebooks | 2 notebooks | Analysé — résultats disponibles, réserves documentées |
| Vehicle | À compléter | À compléter | À compléter | Structure créée — notebooks à compléter |
| Collision | À compléter | À compléter | À compléter | Structure créée — notebooks à compléter |
| Casualty | À compléter | À compléter | À compléter | Structure créée — notebooks à compléter |
| Chicago | À compléter | À compléter | À compléter | Structure créée — notebooks à compléter |
| Metro | À compléter | À compléter | À compléter | Structure créée — notebooks à compléter |

Les notebooks supervisés existants de `ML/new data/` servent de références historiques. Ils n'ont pas été recopiés dans cette structure et ne doivent pas être comptabilisés comme de nouvelles contributions tant qu'une décision collective de migration n'a pas été prise.
