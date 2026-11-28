"""Vérifie un briefing et met à jour briefings/index.json.
Usage : python3 scripts/valider.py briefings/AAAA-MM-JJ.json"""
import json, sys, os, re
path = sys.argv[1]
d = json.load(open(path, encoding="utf-8"))
err = []
if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", d.get("date", "")): err.append("date invalide")
if os.path.basename(path) != d["date"] + ".json": err.append("nom de fichier différent de la date")
if len(d.get("essentiel", [])) != 5: err.append("L'essentiel doit avoir 5 sujets")
for k in ("economie", "defense"):
    if not 2 <= len(d.get(k, [])) <= 3: err.append(f"{k} : 2 ou 3 points")
if len(d.get("a_surveiller", [])) < 2: err.append("à surveiller : 2 événements")
ids = set()
for sec in ("essentiel", "economie", "defense"):
    for it in d.get(sec, []):
        for f in ("id", "titre", "faits", "pourquoi"):
            if not it.get(f): err.append(f"{sec}/{it.get('id')} : champ {f} manquant")
        if it.get("id") in ids: err.append(f"id en double : {it.get('id')}")
        ids.add(it.get("id"))
        if sec == "essentiel" and not it.get("comprendre"): err.append(f"{it.get('id')} : fiche comprendre manquante")
        for s in it.get("sources", []):
            if not str(s.get("url", "")).startswith("https://"): err.append(f"{it.get('id')} : lien invalide")
        if sec == "essentiel" and not it.get("sources"): err.append(f"{it.get('id')} : aucune source")
mots = sum(len(str(it.get(f, "")).split()) for sec in ("essentiel", "economie", "defense") for it in d[sec] for f in ("titre", "faits", "pourquoi"))
mots += sum(len((w.get("evenement", "") + " " + w.get("enjeu", "")).split()) for w in d["a_surveiller"])
print(f"Mots dans le briefing : {mots}")
if mots > 800: err.append("briefing trop long (> 800 mots)")
if err:
    print("ERREURS :\n- " + "\n- ".join(err)); sys.exit(1)
idx_path = os.path.join(os.path.dirname(path), "index.json")
idx = json.load(open(idx_path)) if os.path.exists(idx_path) else {"dates": []}
dates = set(idx["dates"]) | {d["date"]}
idx["dates"] = sorted(dates, reverse=True)
json.dump(idx, open(idx_path, "w"), indent=2)
print("OK, index mis à jour.")
