# Le Briefing

App iPhone personnelle : chaque matin à 6 h (heure de Mayotte), un briefing de 3 minutes
sur la géopolitique, l'économie et la défense, avec une fiche « Comprendre » par sujet.

- **App** : page web installable (PWA), hébergée gratuitement sur GitHub Pages.
- **Contenu** : généré chaque jour par une tâche programmée Claude qui suit [`PROMPT.md`](PROMPT.md).
- **Données** : un fichier JSON par jour dans `briefings/`, listé dans `briefings/index.json`.

## Installer sur l'iPhone

1. Ouvrir l'adresse de l'app dans **Safari**.
2. Toucher le bouton **Partager**, puis **Sur l'écran d'accueil**.
3. L'app s'ouvre ensuite en plein écran, comme une vraie app.

## Modifier le briefing

Changer `PROMPT.md` suffit : la tâche du lendemain suivra la nouvelle version.

## Vérifier un briefing

```
python3 scripts/valider.py briefings/AAAA-MM-JJ.json
```
