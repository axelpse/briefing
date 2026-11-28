"use strict";

const app = document.getElementById("app");
const cache = {};

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : "#");

const fmtDate = (iso) =>
  new Date(iso + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

async function getJSON(path) {
  if (cache[path]) return cache[path];
  const res = await fetch(path, { cache: "no-cache" });
  if (!res.ok) throw new Error(res.status + " " + path);
  const data = await res.json();
  cache[path] = data;
  return data;
}

const getIndex = () => getJSON("briefings/index.json");
const getDay = (date) => getJSON(`briefings/${date}.json`);

function allItems(day) {
  return [
    ...(day.essentiel || []).map((x) => ({ ...x, rubrique: "L'essentiel" })),
    ...(day.economie || []).map((x) => ({ ...x, rubrique: "Économie" })),
    ...(day.defense || []).map((x) => ({ ...x, rubrique: "Défense" })),
    ...(day.signaux_faibles || []).map((x) => ({ ...x, rubrique: "Signaux faibles" })),
  ];
}

const nbMedias = (item) => new Set((item.sources || []).map((s) => s.nom)).size;

function badge(item) {
  const n = nbMedias(item);
  if (!n) return "";
  if (n === 1) return `<span class="badge b1">⚠️ Source unique, à confirmer</span>`;
  const pays = new Set((item.sources || []).map((s) => s.pays).filter(Boolean)).size;
  const cls = n >= 3 ? "b3" : "b2";
  return `<span class="badge ${cls}">✓ ${n} sources croisées${pays > 1 ? ` · ${pays} pays` : ""}</span>`;
}

function card(item, date, n) {
  const hasFiche = !!item.comprendre;
  const tag = hasFiche ? "a" : "div";
  const href = hasFiche ? ` href="#/jour/${date}/${encodeURIComponent(item.id)}"` : "";
  return `
  <${tag} class="card"${href}>
    <h3>${n ? `<span class="num">${n}.</span>` : ""}${esc(item.titre)}</h3>
    <p>${esc(item.faits)}</p>
    ${item.pourquoi ? `<div class="why">🔎 <b>Pourquoi ça compte :</b> ${esc(item.pourquoi)}</div>` : ""}
    ${hasFiche ? `<span class="more">Comprendre →</span>` : ""}
    ${badge(item)}
  </${tag}>`;
}

async function viewDay(date) {
  const idx = await getIndex();
  if (!date) date = idx.dates[0];
  if (!date) {
    app.innerHTML = `<p class="empty">Aucun briefing pour l'instant. Le premier arrive demain à 6 h.</p>`;
    return;
  }
  const d = await getDay(date);
  const pos = idx.dates.indexOf(date);
  const older = idx.dates[pos + 1];
  const newer = pos > 0 ? idx.dates[pos - 1] : null;

  app.innerHTML = `
    ${d.exemple ? `<div class="banner">Briefing d'exemple pour tester l'app. Les vrais briefings commencent avec la tâche quotidienne de 6 h.</div>` : ""}
    <p class="dateline">${esc(cap(fmtDate(d.date)))}</p>
    <h1>${esc(d.titre_du_jour || "Le briefing du jour")}</h1>
    <p class="meta">Lecture : ${esc(d.temps_lecture || 3)} min · Géopolitique, économie, défense</p>

    <h2 class="section-title">L'essentiel</h2>
    ${(d.essentiel || []).map((x, i) => card(x, date, i + 1)).join("")}

    <h2 class="section-title eco">Économie</h2>
    ${(d.economie || []).map((x) => card(x, date)).join("")}

    <h2 class="section-title def">Défense</h2>
    ${(d.defense || []).map((x) => card(x, date)).join("")}

    ${
      (d.signaux_faibles || []).length
        ? `<h2 class="section-title weak">Signaux faibles</h2>
           <p class="meta">Infos importantes rapportées par une seule source pour l'instant.</p>
           ${d.signaux_faibles.map((x) => card(x, date)).join("")}`
        : ""
    }

    <h2 class="section-title">À surveiller</h2>
    <ul class="watch">
      ${(d.a_surveiller || [])
        .map((w) => `<li><div class="when">${esc(w.quand)}</div><div><b>${esc(w.evenement)}</b></div><div>${esc(w.enjeu)}</div></li>`)
        .join("")}
    </ul>

    <p class="footer">
      ${older ? `<a href="#/jour/${older}">← Veille</a>` : ""}
      ${older && newer ? " · " : ""}
      ${newer ? `<a href="#/jour/${newer}">Lendemain →</a>` : ""}
      <br>Sources : presse française et internationale de référence. Faits et analyse séparés.
    </p>`;
  window.scrollTo(0, 0);
}

async function viewFiche(date, id) {
  const d = await getDay(date);
  const item = allItems(d).find((x) => x.id === id);
  if (!item || !item.comprendre) return viewDay(date);
  const c = item.comprendre;
  const list = (arr) => `<ul>${(arr || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;

  app.innerHTML = `
  <article class="fiche">
    <a class="back" href="#/jour/${date}">← Briefing du ${esc(fmtDate(date))}</a>
    <p class="dateline">${esc(item.rubrique)} · Comprendre</p>
    <h1>${esc(item.titre)}</h1>
    <p class="lead">${esc(item.faits)}</p>
    <p>${badge(item)}</p>
    ${item.non_confirme ? `<p class="unconfirmed">⚠️ ${esc(item.non_confirme)}</p>` : ""}

    <section class="block"><h2>🧭 C'est quoi ?</h2><p>${esc(c.cest_quoi)}</p></section>
    ${racines(c.racines)}
    <section class="block"><h2>⏱️ Pourquoi maintenant ?</h2><p>${esc(c.pourquoi_maintenant)}</p></section>
    <div class="duo">
      <section class="block win"><h2>↗ Qui gagne</h2>${list(c.gagnants)}</section>
      <section class="block lose"><h2>↘ Qui perd</h2>${list(c.perdants)}</section>
    </div>
    ${
      (c.liens || []).length
        ? `<section class="block links"><h2>🔗 Les liens</h2><ul>${c.liens
            .map((l) => `<li><b>${esc(l.sujet)}</b> : ${esc(l.explication)}</li>`)
            .join("")}</ul></section>`
        : ""
    }
    ${
      (item.regards || []).length
        ? `<section class="block"><h2>🌍 Regards croisés</h2><ul>${item.regards
            .map((r) => `<li><b>${esc(r.media)}</b> : ${esc(r.angle)}</li>`)
            .join("")}</ul></section>`
        : ""
    }
    <section class="block"><h2>📍 Et pour moi ?</h2><p>${esc(c.pour_moi)}</p></section>
    ${c.a_retenir ? `<section class="block"><h2>💡 À retenir</h2><p>${esc(c.a_retenir)}</p></section>` : ""}
    <section class="block sources"><h2>📰 Pour aller plus loin</h2><ul>${(item.sources || [])
      .map((s) => `<li><a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener">${esc(s.nom)}${s.pays ? " (" + esc(s.pays) + ")" : ""}${s.titre ? " : " + esc(s.titre) : ""}</a></li>`)
      .join("")}</ul></section>
  </article>`;
  window.scrollTo(0, 0);
}

function racines(r) {
  if (!r) return "";
  return `<section class="block roots"><h2>📜 Les racines</h2>
    ${r.origines ? `<p>${esc(r.origines)}</p>` : ""}
    ${
      (r.dates_cles || []).length
        ? `<ol class="timeline">${r.dates_cles
            .map((x) => `<li><span class="yr">${esc(x.date)}</span><span>${esc(x.fait)}</span></li>`)
            .join("")}</ol>`
        : ""
    }
    ${r.precedent ? `<p class="precedent"><b>Un précédent :</b> ${esc(r.precedent)}</p>` : ""}
  </section>`;
}

async function viewArchives() {
  const idx = await getIndex();
  app.innerHTML = `
    <h1>Archives</h1>
    <p class="meta">${idx.dates.length} briefing${idx.dates.length > 1 ? "s" : ""}</p>
    <ul class="archive-list">
      ${idx.dates.map((dt) => `<li><a href="#/jour/${dt}">${esc(cap(fmtDate(dt)))}<span>Lire →</span></a></li>`).join("")}
    </ul>`;
  window.scrollTo(0, 0);
}

/* ---------- Apprendre ---------- */

const PROG_KEY = "briefing-progression";
const prog = () => JSON.parse(localStorage.getItem(PROG_KEY) || '{"lues":{},"quiz":{}}');
const saveProg = (p) => localStorage.setItem(PROG_KEY, JSON.stringify(p));

async function viewParcours() {
  const [parcours, dispo] = await Promise.all([getJSON("apprendre/parcours.json"), getJSON("apprendre/lecons/index.json")]);
  const ok = new Set(dispo.lecons);
  const p = prog();
  const toutes = parcours.modules.flatMap((m) => m.lecons);
  const nbLues = toutes.filter((l) => p.lues[l.id]).length;
  const suivante = toutes.find((l) => ok.has(l.id) && !p.lues[l.id]);
  const pct = Math.round((100 * nbLues) / toutes.length);

  app.innerHTML = `
    <p class="dateline">Apprendre</p>
    <h1>${esc(parcours.titre)}</h1>
    <p class="meta">${esc(parcours.description)}</p>
    <div class="progress"><div style="width:${pct}%"></div></div>
    <p class="meta">${nbLues} leçon${nbLues > 1 ? "s" : ""} lue${nbLues > 1 ? "s" : ""} sur ${toutes.length}</p>
    ${
      suivante
        ? `<a class="card next" href="#/apprendre/${suivante.id}"><span class="more">À lire maintenant</span><h3>${esc(suivante.titre)}</h3><p>${esc(suivante.resume)}</p></a>`
        : ""
    }
    ${parcours.modules
      .map((m) => {
        const lues = m.lecons.filter((l) => p.lues[l.id]).length;
        return `<h2 class="section-title">${esc(m.titre)} <span class="mcount">${lues}/${m.lecons.length}</span></h2>
        <p class="meta mdesc">${esc(m.description)}</p>
        <ul class="lessons">${m.lecons
          .map((l) => {
            const etat = p.lues[l.id] ? "lue" : ok.has(l.id) ? "dispo" : "bientot";
            const icone = etat === "lue" ? "✓" : etat === "dispo" ? "●" : "○";
            const score = p.quiz[l.id] ? ` · quiz ${p.quiz[l.id]}` : "";
            const inner = `<span class="ico ${etat}">${icone}</span><span><b>${esc(l.titre)}</b><br><small>${
              etat === "bientot" ? "Bientôt disponible" : esc(l.resume) + score
            }</small></span>`;
            return `<li>${etat === "bientot" ? `<div class="lesson off">${inner}</div>` : `<a class="lesson" href="#/apprendre/${l.id}">${inner}</a>`}</li>`;
          })
          .join("")}</ul>`;
      })
      .join("")}
    <p class="footer">Une nouvelle leçon chaque matin avec le briefing. Sources croisées, comme pour l'actualité.</p>`;
  window.scrollTo(0, 0);
}

async function viewLecon(id) {
  const [parcours, l] = await Promise.all([getJSON("apprendre/parcours.json"), getJSON(`apprendre/lecons/${id}.json`)]);
  const toutes = parcours.modules.flatMap((m) => m.lecons.map((x) => ({ ...x, module: m.titre })));
  const i = toutes.findIndex((x) => x.id === id);
  const suiv = toutes[i + 1];
  const p = prog();

  app.innerHTML = `
  <article class="fiche lecon">
    <a class="back" href="#/apprendre">← Le parcours</a>
    <p class="dateline">${esc(toutes[i]?.module || "")} · ${esc(l.temps_lecture || 5)} min</p>
    <h1>${esc(l.titre)}</h1>
    <p class="lead">${esc(l.accroche)}</p>
    ${(l.sections || []).map((s) => `<section class="block"><h2>${esc(s.titre)}</h2>${String(s.texte || "").split(/\n\n+/).map((t) => `<p>${esc(t)}</p>`).join("")}</section>`).join("")}
    ${
      (l.chiffres || []).length
        ? `<div class="figures">${l.chiffres.map((c) => `<div class="figure"><b>${esc(c.valeur)}</b><span>${esc(c.legende)}</span></div>`).join("")}</div>`
        : ""
    }
    ${racines(l.racines)}
    ${(l.a_retenir || []).length ? `<section class="block"><h2>💡 À retenir</h2><ul>${l.a_retenir.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></section>` : ""}
    ${l.dans_l_actu ? `<section class="block"><h2>📰 Dans l'actualité</h2><p>${esc(l.dans_l_actu)}</p></section>` : ""}
    ${
      (l.quiz || []).length
        ? `<section class="block quiz"><h2>🧠 Testez-vous</h2>${l.quiz
            .map(
              (q, qi) => `<div class="q" data-q="${qi}"><p><b>${qi + 1}. ${esc(q.question)}</b></p>${q.choix
                .map((c, ci) => `<button class="choice" data-q="${qi}" data-c="${ci}">${esc(c)}</button>`)
                .join("")}<p class="expl" hidden>${esc(q.explication)}</p></div>`
            )
            .join("")}<p class="score" hidden></p></section>`
        : ""
    }
    <section class="block sources"><h2>📚 Sources et pour aller plus loin</h2><ul>${(l.sources || [])
      .map((s) => `<li><a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener">${esc(s.nom)}${s.titre ? " : " + esc(s.titre) : ""}</a></li>`)
      .join("")}</ul></section>
    <button class="done ${p.lues[id] ? "is-done" : ""}" id="markRead">${p.lues[id] ? "✓ Leçon lue" : "Marquer comme lue"}</button>
    ${suiv ? `<p class="footer">Leçon suivante : <a href="#/apprendre/${suiv.id}">${esc(suiv.titre)}</a></p>` : ""}
  </article>`;

  const answered = {};
  app.querySelectorAll(".choice").forEach((b) =>
    b.addEventListener("click", () => {
      const qi = +b.dataset.q, ci = +b.dataset.c;
      if (qi in answered) return;
      const bonne = l.quiz[qi].reponse;
      answered[qi] = ci === bonne;
      app.querySelectorAll(`.choice[data-q="${qi}"]`).forEach((x) => {
        x.disabled = true;
        if (+x.dataset.c === bonne) x.classList.add("good");
        else if (x === b) x.classList.add("bad");
      });
      app.querySelector(`.q[data-q="${qi}"] .expl`).hidden = false;
      if (Object.keys(answered).length === l.quiz.length) {
        const n = Object.values(answered).filter(Boolean).length;
        const el = app.querySelector(".score");
        el.textContent = `Score : ${n}/${l.quiz.length}`;
        el.hidden = false;
        const pr = prog();
        pr.quiz[id] = `${n}/${l.quiz.length}`;
        pr.lues[id] = true;
        saveProg(pr);
        const mr = document.getElementById("markRead");
        mr.textContent = "✓ Leçon lue";
        mr.classList.add("is-done");
      }
    })
  );
  document.getElementById("markRead").addEventListener("click", (e) => {
    const pr = prog();
    if (pr.lues[id]) delete pr.lues[id];
    else pr.lues[id] = true;
    saveProg(pr);
    e.target.textContent = pr.lues[id] ? "✓ Leçon lue" : "Marquer comme lue";
    e.target.classList.toggle("is-done", !!pr.lues[id]);
  });
  window.scrollTo(0, 0);
}

async function route() {
  const parts = location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  try {
    if (parts[0] === "archives") return await viewArchives();
    if (parts[0] === "apprendre" && parts[1]) return await viewLecon(parts[1]);
    if (parts[0] === "apprendre") return await viewParcours();
    if (parts[0] === "jour" && parts[2]) return await viewFiche(parts[1], parts[2]);
    if (parts[0] === "jour") return await viewDay(parts[1]);
    return await viewDay();
  } catch (e) {
    console.error(e);
    app.innerHTML = `<p class="empty">Impossible de charger le briefing. Vérifie ta connexion puis réessaie.</p>`;
  }
}

window.addEventListener("hashchange", route);
document.addEventListener("visibilitychange", () => {
  // Au retour sur l'app, recharge l'index pour voir le nouveau briefing du matin.
  if (document.visibilityState === "visible") {
    delete cache["briefings/index.json"];
    if (!location.hash || location.hash === "#/") route();
  }
});
route();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
