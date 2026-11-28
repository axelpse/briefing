"""Collecte les titres des dernières 30 heures dans les flux RSS publics des médias.

Lancé chaque matin par GitHub Actions (.github/workflows/collecte.yml), avant la rédaction du briefing.
Résultat : sources/AAAA-MM-JJ.json (date de Mayotte), lu ensuite par Claude pour croiser les sources.
Bibliothèque standard uniquement.
"""
import json, os, re, sys, html
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from concurrent.futures import ThreadPoolExecutor

MAYOTTE = timezone(timedelta(hours=3))
FENETRE = timedelta(hours=30)
MAX_PAR_FLUX = 40

# nom, pays, langue, url
FLUX = [
    # France
    ("Le Monde", "France", "fr", "https://www.lemonde.fr/international/rss_full.xml"),
    ("Le Monde", "France", "fr", "https://www.lemonde.fr/economie/rss_full.xml"),
    ("France Info", "France", "fr", "https://www.francetvinfo.fr/monde.rss"),
    ("Libération", "France", "fr", "https://www.liberation.fr/arc/outboundfeeds/rss-all/?outputType=xml"),
    ("Courrier international", "France", "fr", "https://www.courrierinternational.com/feed/all/rss.xml"),
    ("Le Monde diplomatique", "France", "fr", "https://www.monde-diplomatique.fr/spip.php?page=backend"),
    ("Mediapart", "France", "fr", "https://www.mediapart.fr/articles/feed"),
    ("RFI", "France", "fr", "https://www.rfi.fr/fr/rss"),
    ("France 24", "France", "fr", "https://www.france24.com/fr/rss"),
    ("Opex360", "France", "fr", "https://www.opex360.com/feed/"),
    # Agences (via Google News, leurs flux directs étant fermés)
    ("Reuters", "International", "en", "https://news.google.com/rss/search?q=when:1d+site:reuters.com+world&hl=en-US&gl=US&ceid=US:en"),
    ("AP", "International", "en", "https://news.google.com/rss/search?q=when:1d+site:apnews.com+world&hl=en-US&gl=US&ceid=US:en"),
    ("AFP", "International", "fr", "https://news.google.com/rss/search?q=when:1d+AFP+international&hl=fr&gl=FR&ceid=FR:fr"),
    # Royaume-Uni
    ("BBC", "Royaume-Uni", "en", "https://feeds.bbci.co.uk/news/world/rss.xml"),
    ("BBC", "Royaume-Uni", "en", "https://feeds.bbci.co.uk/news/business/rss.xml"),
    ("The Guardian", "Royaume-Uni", "en", "https://www.theguardian.com/world/rss"),
    ("The Guardian", "Royaume-Uni", "en", "https://www.theguardian.com/business/economics/rss"),
    # Europe
    ("Deutsche Welle", "Allemagne", "en", "https://rss.dw.com/rdf/rss-en-all"),
    ("Süddeutsche Zeitung", "Allemagne", "de", "https://rss.sueddeutsche.de/rss/Politik"),
    ("El País", "Espagne", "es", "https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/internacional/portada"),
    ("Le Temps", "Suisse", "fr", "https://www.letemps.ch/articles.rss"),
    ("RTBF", "Belgique", "fr", "https://rss.rtbf.be/article/rss/highlight_rtbf_info.xml"),
    ("Euronews", "Europe", "en", "https://www.euronews.com/rss"),
    # Amériques
    ("NPR", "États-Unis", "en", "https://feeds.npr.org/1004/rss.xml"),
    ("Radio-Canada", "Canada", "fr", "https://ici.radio-canada.ca/rss/96"),
    # Moyen-Orient, Asie
    ("Al Jazeera", "Qatar", "en", "https://www.aljazeera.com/xml/rss/all.xml"),
    ("NHK World", "Japon", "en", "https://www3.nhk.or.jp/rss/news/cat6.xml"),
    ("The Hindu", "Inde", "en", "https://www.thehindu.com/news/international/feeder/default.rss"),
    ("South China Morning Post", "Hong Kong", "en", "https://www.scmp.com/rss/91/feed"),
    # Afrique, océan Indien
    ("The Conversation Afrique", "Afrique", "fr", "https://theconversation.com/fr/topics/afrique-21016/articles.atom"),
    ("Jeune Afrique", "Afrique", "fr", "https://www.jeuneafrique.com/feed/"),
    ("Le Journal de Mayotte", "Mayotte", "fr", "https://lejournaldemayotte.yt/feed/"),
    ("Clicanoo", "La Réunion", "fr", "https://www.clicanoo.re/rss"),
    # Défense
    ("Defense News", "États-Unis", "en", "https://www.defensenews.com/arc/outboundfeeds/rss/"),
]

UA = "Mozilla/5.0 (compatible; LeBriefing/1.0; lecteur RSS personnel)"


def texte(el):
    if el is None:
        return ""
    t = "".join(el.itertext()) if len(el) else (el.text or "")
    t = re.sub(r"<[^>]+>", " ", html.unescape(t))
    return re.sub(r"\s+", " ", t).strip()


def enfant(item, *noms):
    for n in noms:
        for c in item:
            tag = c.tag.split("}")[-1]
            if tag == n:
                return c
    return None


def date_de(item):
    el = enfant(item, "pubDate", "published", "updated", "date")
    if el is None or not (el.text or "").strip():
        return None
    s = el.text.strip()
    try:
        d = parsedate_to_datetime(s)
    except Exception:
        try:
            d = datetime.fromisoformat(s.replace("Z", "+00:00"))
        except Exception:
            return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=timezone.utc)
    return d


def lien_de(item):
    el = enfant(item, "link")
    if el is None:
        return ""
    return (el.get("href") or el.text or "").strip()


def lire(flux):
    nom, pays, langue, url = flux
    try:
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=20) as r:
            racine = ET.fromstring(r.read())
    except Exception as e:
        return flux, [], str(e)[:120]
    items = [e for e in racine.iter() if e.tag.split("}")[-1] in ("item", "entry")]
    maintenant = datetime.now(timezone.utc)
    sortie = []
    for it in items[:MAX_PAR_FLUX * 2]:
        d = date_de(it)
        if d and maintenant - d > FENETRE:
            continue
        titre = texte(enfant(it, "title"))
        if not titre:
            continue
        resume = texte(enfant(it, "description", "summary", "encoded"))[:400]
        sortie.append({
            "media": nom, "pays": pays, "langue": langue,
            "titre": titre, "resume": resume, "url": lien_de(it),
            "date": d.isoformat() if d else None,
        })
        if len(sortie) >= MAX_PAR_FLUX:
            break
    return flux, sortie, None


def main():
    jour = datetime.now(MAYOTTE).strftime("%Y-%m-%d")
    with ThreadPoolExecutor(8) as ex:
        resultats = list(ex.map(lire, FLUX))
    articles, bilan = [], []
    for (nom, pays, _, url), items, err in resultats:
        articles += items
        bilan.append({"media": nom, "url": url, "articles": len(items), "erreur": err})
        print(f"{'ERREUR' if err else 'ok':6} {len(items):3}  {nom}  {err or ''}")
    os.makedirs("sources", exist_ok=True)
    chemin = f"sources/{jour}.json"
    json.dump({"date": jour, "collecte": datetime.now(timezone.utc).isoformat(), "bilan": bilan, "articles": articles},
              open(chemin, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    # On ne garde que 7 jours de collecte brute.
    limite = (datetime.now(MAYOTTE) - timedelta(days=7)).strftime("%Y-%m-%d")
    for f in os.listdir("sources"):
        if f.endswith(".json") and f[:10] < limite:
            os.remove(os.path.join("sources", f))
    medias_ok = len({b["media"] for b in bilan if b["articles"]})
    print(f"{len(articles)} articles de {medias_ok} médias -> {chemin}")
    if medias_ok < 5:
        sys.exit("Trop peu de médias joignables.")


if __name__ == "__main__":
    main()
