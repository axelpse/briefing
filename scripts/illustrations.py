"""Vérifie les cartes et images d'un briefing ou d'une leçon (utilisé par valider.py et valider_lecon.py)."""
import json, os, urllib.request

_CODES = None
def codes_monde():
    global _CODES
    if _CODES is None:
        p = os.path.join(os.path.dirname(__file__), "..", "pays", "monde.json")
        _CODES = set(json.load(open(p, encoding="utf-8")))
    return _CODES

PROJECTIONS = {None, "mercator", "peters", "comparer"}

def _lat_lon(v):
    return isinstance(v, (list, tuple)) and len(v) == 2 and -90 <= v[0] <= 90 and -180 <= v[1] <= 180

def verifier_carte(c, ou):
    err = []
    if not isinstance(c, dict): return [f"{ou} : carte invalide (objet attendu)"]
    if not c.get("titre"): err.append(f"{ou} : la carte n'a pas de titre")
    if not c.get("legende"): err.append(f"{ou} : la carte n'a pas de legende (ce qu'il faut y voir)")
    if c.get("projection") not in PROJECTIONS: err.append(f"{ou} : projection inconnue ({c.get('projection')}), choisir mercator, peters ou comparer")
    b = c.get("bbox")
    if b is not None:
        if not (isinstance(b, list) and len(b) == 4 and all(isinstance(x, (int, float)) for x in b)):
            err.append(f"{ou} : bbox doit être [lonMin, latMin, lonMax, latMax]")
        elif not (-180 <= b[0] <= 180 and -180 <= b[2] <= 180 and -90 <= b[1] < b[3] <= 90):
            err.append(f"{ou} : bbox hors limites ({b})")
    if "centre" in c and not (isinstance(c["centre"], (int, float)) and -180 <= c["centre"] <= 180):
        err.append(f"{ou} : centre doit être une longitude")
    groupes = c.get("groupes", [])
    if len(groupes) > 4: err.append(f"{ou} : 4 groupes de pays au maximum")
    for g in groupes:
        if not g.get("nom"): err.append(f"{ou} : un groupe de pays n'a pas de nom")
        inconnus = [k for k in g.get("pays", []) if k not in codes_monde()]
        if inconnus: err.append(f"{ou} : codes pays inconnus {inconnus} (codes ISO à 2 lettres de pays/monde.json)")
        if not g.get("pays"): err.append(f"{ou} : le groupe « {g.get('nom')} » n'a aucun pays")
    for p in c.get("points", []):
        if not p.get("nom") or not _lat_lon([p.get("lat", 999), p.get("lon", 999)]):
            err.append(f"{ou} : point invalide {p} (nom, lat, lon)")
        if p.get("cote") not in (None, "gauche", "droite"): err.append(f"{ou} : cote doit valoir gauche ou droite")
    for f in c.get("fleches", []):
        if not (_lat_lon(f.get("de")) and _lat_lon(f.get("vers"))):
            err.append(f"{ou} : flèche invalide {f} (de et vers = [lat, lon])")
    if not (groupes or c.get("points") or c.get("fleches")):
        err.append(f"{ou} : la carte ne montre rien (ajoute des groupes de pays, des points ou des flèches)")
    return err

def verifier_image(im, ou, reseau=True):
    """Erreurs bloquantes, et un avertissement si l'image ne répond pas."""
    err, avert = [], []
    if not isinstance(im, dict): return [f"{ou} : image invalide"], []
    url = str(im.get("url", ""))
    if not url.startswith("https://upload.wikimedia.org/"):
        err.append(f"{ou} : l'image doit venir de Wikimedia Commons (https://upload.wikimedia.org/…)")
    for f in ("legende", "credit", "source"):
        if not im.get(f): err.append(f"{ou} : image sans champ {f}")
    if reseau and not err:
        try:
            req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": "briefing-validateur/1.0"})
            urllib.request.urlopen(req, timeout=10)
        except urllib.error.HTTPError as e:
            if e.code == 404: err.append(f"{ou} : image introuvable (404) : {url}")
            else: avert.append(f"{ou} : image non vérifiée ({e.code})")
        except Exception as e:
            avert.append(f"{ou} : image non vérifiée ({e.__class__.__name__})")
    return err, avert

def verifier_objet(o, ou):
    """Vérifie carte et image d'un sujet ou d'une section. Renvoie (erreurs, avertissements, a_une_illustration)."""
    err, avert = [], []
    if o.get("carte") is not None: err += verifier_carte(o["carte"], ou)
    if o.get("image") is not None:
        e, a = verifier_image(o["image"], ou); err += e; avert += a
    return err, avert, bool(o.get("carte") or o.get("image"))
