/* Moteur d'analyse embarqué — miroir de src/analysis + src/builder en JavaScript.
   Données : window.CR_DATA (généré par scripts/export_mobile_data.py). */
(function (global) {
  'use strict';
  const D = global.CR_DATA || {};
  const rules = {};
  (D.rules || []).forEach(r => { rules[r.k] = r; });

  const key = name => String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const baseKey = k => String(k || '').replace(/_(evo|hero)$/, '');
  const rule = k => rules[key(k)] || { e: 3, r: ['unknown'], a: [], s: [], w: [] };
  const elixir = k => rule(k).e;
  const has = (k, role) => rule(k).r.indexOf(role) >= 0;
  const isWC = k => has(k, 'win_condition');
  const isSpell = k => has(k, 'spell');
  const isBuilding = k => has(k, 'building');
  const hasAir = k => has(k, 'air_defense');

  function synergyPairs(keys) {
    const out = [];
    for (let i = 0; i < keys.length; i++) {
      for (let j = i + 1; j < keys.length; j++) {
        const a = rule(keys[i]), b = rule(keys[j]);
        if (b.s.indexOf(keys[i]) >= 0 || a.s.indexOf(keys[j]) >= 0) out.push([keys[i], keys[j]]);
      }
    }
    return out;
  }
  function weaknessesFor(keys) {
    const out = new Set();
    keys.forEach(k => (rule(k).w || []).forEach(x => out.add(x)));
    return Array.from(out);
  }
  function archetypes(keys, limit) {
    const scores = {};
    keys.forEach(k => (rule(k).a || []).forEach(a => { scores[a] = (scores[a] || 0) + 1; }));
    return Object.entries(scores).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit || 2).map(x => x[0]);
  }
  const ARCH_LABELS = {
    beatdown: 'Beatdown', cycle: 'Cycle rapide', control: 'Contrôle', siege: 'Siège',
    bridge_spam: 'Bridge spam', hog_cycle: 'Hog cycle', golem_beatdown: 'Golem beatdown',
    lava_air: 'Lava / Air', miner_chip: 'Miner chip', pekka_control: 'PEKKA contrôle',
    bait: 'Appât', logbait: 'Logbait', air: 'Air', swarm: 'Groupes'
  };
  const archLabel = a => ARCH_LABELS[a] || String(a || '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

  function normalizeCard(raw) {
    const english = raw.name || '';
    const k = key(english);
    const name = (global.CR_FR && global.CR_FR[k]) || english;
    return {
      id: raw.id || 0, name, key: k, level: raw.level || 1,
      maxLevel: raw.maxLevel || 15, evo: (raw.evolutionLevel || 0) > 0
    };
  }
  function normalizeDeck(raws) { return (raws || []).filter(x => x && x.name).map(normalizeCard); }

  /* ---------------- Audit du deck ---------------- */
  function analyzeDeck(deckRaw, profile) {
    const deck = normalizeDeck(deckRaw);
    if (!deck.length) return { score: 0, grade: 'E', strengths: [], weaknesses: ['Aucun deck actif.'], recommendations: [] };
    const costs = deck.map(c => elixir(c.key));
    const avg = costs.reduce((a, b) => a + b, 0) / costs.length;
    const curve = { '1-2': 0, 3: 0, 4: 0, '5+': 0 };
    costs.forEach(c => { const b = c <= 2 ? '1-2' : c === 3 ? '3' : c === 4 ? '4' : '5+'; curve[b]++; });
    const wcs = deck.filter(c => isWC(c.key)).map(c => c.name);
    const spells = deck.filter(c => isSpell(c.key)).map(c => c.name);
    const buildings = deck.filter(c => isBuilding(c.key)).map(c => c.name);
    const air = deck.filter(c => hasAir(c.key)).map(c => c.name);
    const pairs = synergyPairs(deck.map(c => c.key));
    const king = profile ? (profile.kingTowerLevel || 0) : 0;
    const ratios = deck.map(c => c.level / Math.max(c.maxLevel, 1)).sort((a, b) => a - b);
    const medianRatio = ratios[Math.floor(ratios.length / 2)];
    const under = deck.filter(c => {
      const reachable = Math.min(c.maxLevel, king ? king + 1 : c.maxLevel);
      return reachable - c.level >= 3 || c.level / Math.max(c.maxLevel, 1) < medianRatio - 0.15;
    }).map(c => ({ name: c.name, level: c.level, max: c.maxLevel }));

    const strengths = [], weaknesses = [], recs = [];
    if (avg <= 3.3) strengths.push(`Cycle rapide (${avg.toFixed(2)} élixir) : rotation efficace.`);
    else if (avg <= 4) strengths.push('Coût moyen équilibré.');
    if (wcs.length === 1) strengths.push(`Une seule win condition (${wcs[0]}) : plan clair.`);
    if (air.length >= 2) strengths.push(`Bonne couverture anti-air (${air.length} cartes).`);
    if (spells.length >= 2) strengths.push('Deux sorts pour gérer les défenses.');
    if (pairs.length >= 2) strengths.push(`${pairs.length} synergies fortes identifiées.`);

    if (!wcs.length) { weaknesses.push('Aucune win condition.'); recs.push('Ajoutez une win condition (Hog Rider, Miner, Giant…).'); }
    else if (wcs.length > 2) { weaknesses.push(`${wcs.length} win conditions : pushes dispersés.`); recs.push('Réduisez à une ou deux win conditions.'); }
    if (avg >= 4.3) { weaknesses.push(`Coût moyen élevé (${avg.toFixed(2)}).`); recs.push('Ajoutez une carte à 1-2 élixir pour accélérer le cycle.'); }
    if (!spells.length) { weaknesses.push('Aucun sort.'); recs.push('Incluez au moins un sort (The Log, Fireball, Zap…).'); }
    if (!air.length) { weaknesses.push('Aucune défense anti-air.'); recs.push('Ajoutez Musketeer, Archers ou Bats.'); }
    if (under.length) { weaknesses.push(`${under.length} carte(s) sous-évoluée(s).`); recs.push('Montez en niveau les cartes sous-évoluées.'); }

    let score = 100;
    if (!wcs.length) score -= 25; else if (wcs.length > 2) score -= 15;
    if (avg >= 4.3) score -= Math.min(25, Math.round((avg - 4.3) * 20) + 5);
    if (!spells.length) score -= 15;
    if (!air.length) score -= 12;
    score -= Math.min(20, under.length * 4);
    score = Math.max(0, Math.min(100, score + Math.min(8, pairs.length * 2)));
    const grade = score >= 90 ? 'A' : score >= 80 ? 'B' : score >= 70 ? 'C' : score >= 60 ? 'D' : 'E';
    const attackRoles = ['win_condition', 'tank', 'chip', 'support'];
    const defenseRoles = ['defense', 'building', 'air_defense'];
    const attack = deck.filter(c => attackRoles.some(r => rule(c.key).r.indexOf(r) >= 0)).length;
    const defense = deck.filter(c => defenseRoles.some(r => rule(c.key).r.indexOf(r) >= 0)).length;
    const balance = attack > defense + 2 ? 'orienté attaque' : defense > attack + 2 ? 'orienté défense' : 'équilibré';
    const cheap = costs.filter(c => c <= 3).length;
    const cycle = avg <= 3.3 || cheap >= 5 ? 'cycle rapide' : avg <= 4 ? 'cycle moyen' : 'cycle lent';
    return { score, grade, avg, curve, wcs, spells, buildings, air, attack, defense, balance, cycle, under, pairs, strengths, weaknesses, recs };
  }

  /* ---------------- Analyse des combats ---------------- */
  function analyzeBattles(rawBattles) {
    const battles = (rawBattles || []).map(b => {
      let own = {}, foe = {}, mode = {};
      if (b.team && b.team[0]) own = b.team[0];
      if (b.opponent && b.opponent[0]) foe = b.opponent[0];
      if (b.gameMode) mode = b.gameMode;
      const crowns = own.crowns || 0, against = foe.crowns || 0;
      let result = (b.result || '').toLowerCase();
      if (!result) result = crowns > against ? 'win' : crowns < against ? 'loss' : 'draw';
      return {
        result, crowns, against,
        foe: (foe.cards || foe.deck || []).map(c => key(c.name)), mode: mode.name || ''
      };
    });
    const total = battles.length;
    if (!total) return { total: 0, recs: ['Historique vide : jouez quelques matchs.'] };
    const wins = battles.filter(b => b.result === 'win').length;
    const losses = battles.filter(b => b.result === 'loss').length;
    const winrate = 100 * wins / total;
    const crowns = battles.reduce((s, b) => s + b.crowns, 0) / total;
    const against = battles.reduce((s, b) => s + b.against, 0) / total;
    const counters = {};
    battles.forEach(b => {
      new Set(b.foe.filter(isWC)).forEach(k => { counters[k] = counters[k] || { seen: 0, losses: 0 }; counters[k].seen++; if (b.result === 'loss') counters[k].losses++; });
    });
    const tr = k => (global.CR_FR && global.CR_FR[k]) || k.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    const matchups = Object.entries(counters).map(([k, v]) => ({
      key: k, name: tr(k),
      losses: v.losses, seen: v.seen,
      answers: (rule(k).w || []).slice(0, 3).map(tr)
    })).sort((a, b) => b.losses - a.losses || b.seen - a.seen).slice(0, 3);
    const recs = [];
    if (winrate >= 60) recs.push('Bonne régularité : conservez votre deck.');
    else if (winrate < 45) recs.push(`Winrate de ${winrate.toFixed(0)}% : envisagez un deck plus rapide.`);
    if (crowns < 1.5) recs.push('Peu de couronnes marquées : améliorez la conversion des pushes.');
    if (against > 1.8) recs.push('Défense perméable : renforcez anti-air et anti-tank.');
    matchups.slice(0, 2).forEach(m => recs.push(`Contre ${m.name} (${m.losses} défaite(s)) : ${m.answers.join(', ') || 'défense ciblée'}.`));
    return { total, wins, losses, winrate, crowns, against, matchups, recs, recent: battles.slice(-5).map(b => b.result === 'win' ? 'V' : b.result === 'loss' ? 'D' : 'N') };
  }

  /* ---------------- Générateur de decks ---------------- */
  function generateDecks(ownedRaw, opts) {
    const opts2 = opts || {};
    const owned = normalizeDeck(ownedRaw);
    const pool = {};
    owned.forEach(c => { pool[c.key] = c; });
    const excluded = new Set((opts2.exclude || []).map(k => baseKey(key(k))));
    const lockedKeys = (opts2.lock || []).map(k => baseKey(key(k)));
    Object.keys(excluded).forEach(k => {});
    excluded.forEach(k => delete pool[k]);
    const locked = lockedKeys.map(k => pool[k]).filter(Boolean);
    if (Object.keys(pool).length < 8) throw new Error('Il faut au moins 8 cartes possédées.');

    const rank = (c, arch) => (c.level / Math.max(c.maxLevel, 1)) * 10 + Math.min(10, Object.keys(pool).filter(o => {
      const other = pool[o];
      return o !== c.key && ((rule(c.key).s || []).indexOf(o) >= 0 || (rule(o).s || []).indexOf(c.key) >= 0);
    }).length) * 0.35 + (arch && (rule(c.key).a || []).indexOf(arch) >= 0 ? 2 : 0);
    const ranked = Object.values(pool).sort((a, b) => rank(b) - rank(a));
    const wcs = ranked.filter(c => isWC(c.key));
    const primaries = [];
    [ ...locked.filter(c => isWC(c.key)), ...wcs, ...ranked ].forEach(c => {
      if (!primaries.some(p => p.key === c.key)) primaries.push(c);
    });
    const count = Math.max(1, opts2.count || 3);
    const signatures = new Set();
    const results = [];

    for (let index = 0; index < count * 8 && results.length < count; index++) {
      const primary = primaries[index % primaries.length];
      const arch = opts2.strategy || (archetypes([primary.key], 1)[0] || 'control');
      const chosen = {};
      const add = c => { if (c && !chosen[c.key] && Object.keys(chosen).length < 8) { chosen[c.key] = c; return true; } return false; };
      locked.forEach(add);
      add(primary);
      if (index % 3 === 1) {
        const other = ranked.filter(c => isWC(c.key) && !chosen[c.key]);
        if (other.length && Object.values(chosen).filter(c => isWC(c.key)).length < 2) add(other[0]);
      }
      const spells = Object.values(pool).filter(c => isSpell(c.key)).sort((a, b) => b.level / b.maxLevel - a.level / a.maxLevel);
      [spells.filter(c => elixir(c.key) <= 3), spells.filter(c => elixir(c.key) >= 4 && elixir(c.key) <= 6), spells.filter(c => elixir(c.key) >= 7)].forEach(g => {
        for (const c of g) { if (add(c)) break; }
      });
      const need = role => !Object.values(chosen).some(c => has(c.key, role));
      const roles = ['air_defense', 'defense', 'support', 'splash', 'cycle'];
      while (Object.keys(chosen).length < 8) {
        const atCap = Object.values(chosen).filter(c => isWC(c.key)).length >= 2;
        const candidates = Object.values(pool).filter(c => !chosen[c.key] && !(atCap && isWC(c.key)));
        if (!candidates.length) break;
        const scoreOf = c => {
          let s = (c.level / Math.max(c.maxLevel, 1)) * 30;
          s += Object.values(chosen).filter(o => (rule(c.key).s || []).indexOf(o.key) >= 0 || (rule(o.key).s || []).indexOf(c.key) >= 0).length * 6;
          roles.forEach(r => { if (has(c.key, r)) s += need(r) ? 10 : 2; });
          if ((rule(c.key).a || []).indexOf(arch) >= 0) s += 6;
          return s;
        };
        candidates.sort((a, b) => scoreOf(b) - scoreOf(a));
        let best = candidates[0];
        if (!need('air_defense')) {
          const air = candidates.filter(c => hasAir(c.key));
          if (air.length) best = air.sort((a, b) => scoreOf(b) - scoreOf(a))[0];
        }
        add(best);
      }
      if (need('air_defense')) {
        const air = Object.values(pool).filter(c => !chosen[c.key] && hasAir(c.key)).sort((a, b) => b.level / b.maxLevel - a.level / a.maxLevel);
        const weak = Object.values(chosen).filter(c => locked.indexOf(c) < 0 && !isWC(c.key)).sort((a, b) => a.level / a.maxLevel - b.level / b.maxLevel)[0];
        if (air.length && weak) { delete chosen[weak.key]; chosen[air[0].key] = air[0]; }
      }
      const cards = Object.values(chosen);
      const sig = cards.map(c => c.key).sort().join('|');
      if (signatures.has(sig)) continue;
      signatures.add(sig);
      const keys = cards.map(c => c.key);
      const avg = keys.reduce((s, k) => s + elixir(k), 0) / keys.length;
      const pairs = synergyPairs(keys);
      const names = {}; cards.forEach(c => { names[c.key] = c.name; });
      const threats = weaknessesFor(keys).filter(k => !names[k]).sort((a, b) => (isWC(b) ? 1 : 0) - (isWC(a) ? 1 : 0));
      const levelAvg = cards.reduce((s, c) => s + c.level, 0) / cards.length;
      const score = Math.max(0, Math.min(100, Math.round(
        levelAvg / 15 * 35 + Math.min(10, pairs.length * 3) +
        (keys.filter(isWC).length === 1 ? 15 : keys.filter(isWC).length === 2 ? 8 : -25) +
        (keys.filter(isSpell).length === 2 ? 10 : keys.filter(isSpell).length === 1 ? 5 : -15) +
        (keys.some(hasAir) ? 8 : -12) + (avg >= 2.6 && avg <= 4 ? 10 : 0)
      )));
      const detailed = cards.slice().sort((a, b) => elixir(a.key) - elixir(b.key)).map(c => {
        const roles = (rule(c.key).r || []).slice().sort();
        const main = roles[0] || 'support';
        return `${c.name} (${elixir(c.key)} el, ${main}) — ${ROLE_WHY[main] || 'complète la courbe du deck'}.`;
      });
      const breakdown = {};
      cards.forEach(c => (rule(c.key).r || []).forEach(r => { breakdown[r] = (breakdown[r] || 0) + 1; }));
      results.push({
        name: `${archLabel(arch)} · ${primary.name}`, cards, avg, arch, score,
        plan: buildPlan(arch, primary.name, cards),
        synergies: pairs.slice(0, 4).map(p => `${names[p[0]]} + ${names[p[1]]}`),
        weaknesses: threats.slice(0, 4).map(k => `Vulnérable à ${(global.CR_FR || {})[k] || k.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())}.`),
        detailed,
        skillNote: SKILL_NOTES[arch] || 'Ce deck demande lecture du match et gestion de l’élixir.',
        breakdown
      });
    }
    return results;
  }

  function buildPlan(arch, primary, cards) {
    const support = cards.filter(c => !isWC(c.key) && !isSpell(c.key)).slice(0, 3).map(c => c.name).join(', ') || 'vos soutiens';
    const spells = cards.filter(c => isSpell(c.key)).map(c => c.name).join(', ') || 'vos sorts';
    if (['beatdown', 'golem_beatdown', 'lava_air'].indexOf(arch) >= 0)
      return `Montez un push derrière ${primary} avec ${support}. Utilisez ${spells} pour détruire les défenses, puis appuyez pour la tour.`;
    if (['cycle', 'hog_cycle'].indexOf(arch) >= 0)
      return `Défendez à bas coût avec ${support}, puis relancez ${primary} dès que le cycle le permet. ${spells} gèrent les réponses adverses.`;
    if (arch === 'siege')
      return `Protégez votre bâtiment de siège avec ${support} et ${spells}. Une fois la tour verrouillée, défendez sans sur-engager.`;
    if (arch === 'miner_chip')
      return `Envoyez ${primary} en harcèlement régulier, défendez avec ${support} et maximisez la valeur de ${spells}.`;
    if (arch === 'bridge_spam')
      return `Exercez une pression constante sur le pont avec ${primary} et ${support}; forcez la dépense, puis concluez avec ${spells}.`;
    return `Défendez activement avec ${support}, punissez les sur-dépenses avec ${primary} et gardez ${spells} pour la fin.`;
  }

  /* Explications pédagogiques des archétypes (spec Master Class §5). */
  const STRATEGY_GUIDE = {
    cycle: {
      label: "Cycle rapide",
      principle: "Défendre à bas coût, puis relancer la win condition avant que l'adversaire n'ait récupéré son élixir.",
      why: "Le deck tourne très vite : vous revoyez vos cartes plus souvent et vous punissez les decks lents qui n'ont pas encore leur défense.",
      synergy: "Canon + Mousquetaire arrêtent la plupart des pushes ; Esprit de glace et Squelettes ne coûtent que 1 élixir et recyclent le deck.",
      example: ["hog_rider", "musketeer", "cannon_evo", "ice_spirit", "skeletons", "fireball", "the_log", "ice_golem"]
    },
    hog_cycle: {
      label: "Hog Cycle",
      principle: "Envoyer le Chevaucheur de cochon dès que la défense adverse est épuisée.",
      why: "À 4 élixir, le Cochon est la win condition la plus rapide : en le relançant souvent, vous forcez l'adversaire à dépenser plus que vous.",
      synergy: "Golem de glace tank les tirs pendant que la Mousquetaire nettoie ; Boule de feu et La bûche dégagent les défenseurs.",
      example: ["hog_rider", "ice_golem", "musketeer", "cannon_evo", "ice_spirit", "skeletons", "fireball", "the_log"]
    },
    beatdown: {
      label: "Beatdown",
      principle: "Construire une grosse attaque derrière un tank et détruire la tour en une ou deux vagues.",
      why: "Le tank absorbe les dégâts pendant que le soutien élimine les défenses : une fois la défense adverse tombée, la tour suit.",
      synergy: "Golem + Bébé dragon / Méga gargouille ; Foudre détruit les tours d'inferno et les bâtiments.",
      example: ["giant_evo", "baby_dragon", "mega_minion", "lightning", "tombstone", "battle_ram_evo", "fireball", "zap"]
    },
    golem_beatdown: {
      label: "Golem Beatdown",
      principle: "Poser le Golem en fond de terrain, accumuler du soutien, puis écraser une lane.",
      why: "Le Golem est le tank le plus résistant : avec un soutien à distance, il force l'adversaire à dépenser toute sa défense sur une seule lane.",
      synergy: "Golem + Bébé dragon / Méga gargouille / Foudre : le dragon nettoie les groupes et Foudre supprime Tour de l'enfer.",
      example: ["golem", "baby_dragon", "ice_wizard_hero", "lightning", "tombstone", "elixir_collector", "fireball", "zap"]
    },
    control: {
      label: "Contrôle",
      principle: "Défendre activement, garder un avantage d'élixir, puis punir avec une contre-attaque.",
      why: "Vous laissez l'adversaire dépenser en premier, vous défendez avec un coût inférieur, puis vous transformez cet avantage en dégâts de tour.",
      synergy: "Bourreau + Tornade regroupent et éliminent ; Fantôme royal et Mousquetaire finissent les survivants.",
      example: ["pekka", "executioner", "tornado", "royal_ghost", "musketeer_evo", "poison", "the_log", "battle_ram"]
    },
    siege: {
      label: "Siège",
      principle: "Protéger un bâtiment de siège qui attaque la tour à distance.",
      why: "Vous n'avez pas à traverser le terrain : votre bâtiment inflige des dégâts constants pendant que vous défendez le contre-push.",
      synergy: "Arc-X + Tesla / Canon forment un mur ; La bûche et Boule de feu dégagent les cartes qui approchent.",
      example: ["x_bow", "tesla_evo", "knight", "archers", "fireball", "the_log", "ice_spirit", "skeletons"]
    },
    bridge_spam: {
      label: "Bridge Spam",
      principle: "Exercer une pression constante sur le pont avec des cartes à bon rapport d'élixir.",
      why: "L'adversaire doit répondre en permanence : il n'a jamais le temps de construire son propre push et finit par dépenser trop.",
      synergy: "Bélier de combat + Bandit forcent la défense ; Électro-sorcier et Foudre punissent les réponses groupées.",
      example: ["battle_ram_evo", "bandit", "electro_wizard_hero", "valkyrie", "fireball", "the_log", "minions", "dark_prince"]
    },
    miner_chip: {
      label: "Miner Chip",
      principle: "Envoyer le Mineur directement sur la tour pour grappiller des dégâts sans gros push.",
      why: "Le Mineur peut être placé n'importe où : vous choisissez le meilleur moment pour frapper et vous accumulez des dégâts de chip.",
      synergy: "Mineur + Poison punissent la défense ; Fût à gobelins et Ballon à squelettes forcent des réponses supplémentaires.",
      example: ["miner", "poison", "goblin_barrel_evo", "skeleton_army", "bats", "fireball", "the_log", "musketeer_hero"]
    },
    logbait: {
      label: "Logbait",
      principle: "Présenter plusieurs cibles pour La bûche afin que l'adversaire gaspille son sort.",
      why: "Quand La bûche est utilisée sur un appât, le Fût à gobelins devient quasiment impossible à arrêter et détruit la tour.",
      synergy: "Princesse, Fût à gobelins et Gang de gobelins forcent La bûche ; une fois le sort dépensé, le Fût passe librement.",
      example: ["goblin_barrel_evo", "princess", "goblin_gang", "skeleton_army", "ice_spirit", "fireball", "the_log", "valkyrie"]
    },
    lava_air: {
      label: "Lava / Air",
      principle: "Monter une attaque aérienne que les decks terrestres ne peuvent pas arrêter.",
      why: "Le Molosse de lave absorbe les tirs pendant que le Ballon et les troupes volantes détruisent les tours sans être bloquées.",
      synergy: "Molosse + Ballon + Bébé dragon ; Flèches nettoient les Gargouilles et Électro-dragon détruit l'anti-air.",
      example: ["lava_hound", "balloon_hero", "baby_dragon", "inferno_dragon_evo", "arrows", "lightning", "tombstone", "fireball"]
    },
    pekka_control: {
      label: "P.E.K.K.A Contrôle",
      principle: "Utiliser la P.E.K.K.A comme défense massive, puis la transformer en contre-attaque.",
      why: "La P.E.K.K.A élimine les tanks adverses seule : après la défense, elle traverse le terrain avec le soutien restant.",
      synergy: "P.E.K.K.A + Bélier de combat / Bandit ; Électro-sorcier et Foudre gèrent les groupes et les bâtiments.",
      example: ["p_e_k_k_a_evo", "battle_ram", "bandit", "electro_wizard_hero", "lightning", "fireball", "the_log", "minions"]
    }
  };

  /* Mode d'emploi offensif, étape par étape, pour chaque archétype. */
  const ATTACK_NOTES = {
    cycle: "1) Défendez le moins cher possible (Canon, Esprits, Squelettes) pour garder un avantage d'élixir. 2) Laissez la défense adverse dépenser, puis envoyez votre win condition derrière elle. 3) Alternez les deux lanes pour empêcher l'adversaire de rotation sa défense. 4) Recommencez avant qu'il n'ait récupéré son élixir : la répétition est votre arme.",
    hog_cycle: "1) Défendez d'abord avec Golem de glace + Mousquetaire en gardant au moins 4 élixir. 2) Dès que leur défense (Canon/Tour infernale) a été dépensée, posez le Chevaucheur de cochon sur l'autre lane. 3) Ajoutez un Esprit de glace ou des Squelettes pour bloquer les troupes qui répondent. 4) Boule de feu / La bûche dégagent le chemin. 5) Relancez le Cochon toutes les 6-8 secondes.",
    beatdown: "1) Attendez l'avantage d'élixir (ne posez pas le tank dans le vide). 2) Posez le tank en fond de terrain, une lane, puis ajoutez le soutien à distance derrière lui. 3) Détruisez la défense adverse avec Foudre / Boule de feu avant qu'elle ne touche le tank. 4) Quand la tour tombe, basculez immédiatement sur l'autre lane avec le soutien restant. 5) Ne défendez que le nécessaire pendant la montée.",
    golem_beatdown: "1) Placez le Golem tout en fond de votre tour, jamais sur le pont. 2) Construisez la vague derrière : Bébé dragon, Méga gargouille, puis sorts. 3) Foudre sur la Tour de l'enfer / bâtiments dès qu'ils apparaissent. 4) Couvrez l'autre lane avec un tombstone ou un petit défenseur. 5) Une fois la première tour détruite, transformez le Golem restant en deuxième poussée.",
    control: "1) Ne commencez pas l'attaque : laissez l'adversaire pousser. 2) Défendez avec Bourreau + Tornade pour tout regrouper, puis finissez avec Fantôme royal ou Mousquetaire. 3) L'élixir gagné devient votre contre-attaque : lancez Bélier de combat ou P.E.K.K.A dès que la défense adverse est désorganisée. 4) Poison sur la tour et les défenseurs. 5) Répétez : chaque bon échange rapporte des dégâts.",
    siege: "1) Protégez votre Arc-X / Mortier avec Tesla ou Canon placés au centre. 2) Attendez que l'adversaire dépense sa réponse avant de poser le bâtiment de siège. 3) Défendez le contre-push avec des cartes à faible coût, sans toucher au bâtiment. 4) Boule de feu et La bûche éliminent les troupes qui s'approchent. 5) Quand la tour est à portée, laissez le bâtiment finir le travail.",
    bridge_spam: "1) Exercez une pression permanente sur le pont avec Bélier de combat et Bandit. 2) Forcez l'adversaire à répondre des deux côtés sans jamais lui laisser construire son push. 3) Électro-sorcier et Foudre punissent les groupes de défenseurs. 4) Dès qu'il sur-dépense pour arrêter une vague, relancez de l'autre côté. 5) Ne défendez pas passivement : votre meilleure défense est la pression.",
    miner_chip: "1) Placez le Mineur sur la tour, jamais sur la défense au début. 2) Ajoutez Poison sur les troupes qui viennent l'arrêter. 3) Alternez les placements pour empêcher l'adversaire d'anticiper. 4) Fût à gobelins / Ballon à squelettes lancés dans l'autre lane forcent des réponses supplémentaires. 5) Accumulez les petits dégâts jusqu'à la fin du match, sans jamais faire de gros push.",
    logbait: "1) Présentez Princesse, Gang de gobelins ou Fût à gobelins pour provoquer La bûche adverse. 2) Dès que La bûche est dépensée sur un appât, envoyez le Fût à gobelins sur la tour. 3) Skeleton Army protège le Fût contre les troupes. 4) Si l'adversaire garde son sort, changez de lane et recommencez. 5) Boule de feu punit les défenseurs groupés.",
    lava_air: "1) Posez le Molosse de lave en fond de terrain. 2) Ajoutez Ballon et Bébé dragon derrière lui pour former une vague aérienne. 3) Flèches nettoient les Gargouilles et les petits anti-air. 4) Électro-dragon / Foudre suppriment les tours d'inferno et l'anti-air lourd. 5) Une fois la défense aérienne adverse détruite, la vague suivante traverse sans obstacle.",
    pekka_control: "1) Utilisez la P.E.K.K.A uniquement en défense sur le tank adverse. 2) Une fois le tank mort, elle avance avec les survivants (Bélier de combat, Bandit). 3) Électro-sorcier ralentit les groupes qui essayent de l'arrêter. 4) Foudre détruit les bâtiments et les tours infernales. 5) Transformez chaque défense réussie en contre-attaque immédiate."
  };

  /* 8 variantes par archétype, dérivées du deck de référence. */
  const VARIANT_POOL = ["firecracker", "archers", "knight", "royal_hogs", "goblin_drill", "zappies",
    "heal_spirit", "arrows", "bats", "valkyrie", "wall_breakers", "skeleton_army", "princess",
    "electro_spirit", "giant", "p_e_k_k_a", "minions", "dark_prince", "tornado", "lightning",
    "poison", "freeze", "rage", "clone"];
  function buildVariantDecks(example, count) {
    const decks = [example.slice()];
    for (let i = 1; i < count; i++) {
      const d = example.slice();
      let changes = 0;
      const wanted = (i % 2 === 0) ? 2 : 1;
      for (let j = 0; j < VARIANT_POOL.length && changes < wanted; j++) {
        const card = VARIANT_POOL[(i * 3 + j) % VARIANT_POOL.length];
        if (d.indexOf(card) !== -1) continue;
        d[(i + j) % d.length] = card;
        changes++;
      }
      if (!decks.some(x => x.join() === d.join())) decks.push(d);
    }
    return decks;
  }
  /* M?ta observ?e en novembre 2026 (Supercell + classements communautaires). */
  const META_NOTES = {
    cycle: "M?ta nov. 2026 : ?volution Canon (tr?s jou?e, 50 % en haut niveau) et cycle ? 2,8-3,2 ?lixir. Les H?ros G?ant / Magicien de glace sont les ajouts les plus polyvalents.",
    hog_cycle: "M?ta nov. 2026 : B?lier de combat ?vo est la win condition la plus pr?sente ; Hog reste une valeur s?re en cycle. Canon ?vo s?curise la d?fense.",
    beatdown: "M?ta nov. 2026 : ?volution G?ant (enrages et laisse une tra?n?e de Fury) et B?lier de combat ?vo. Ces deux ?volutions occupent les 2 slots autoris?s.",
    golem_beatdown: "M?ta nov. 2026 : Golem reste une win condition majeure ; H?ros Magicien de glace apporte un contr?le a?rien rare dans un deck lourd.",
    control: "M?ta nov. 2026 : ?volutions Chevalier (meilleur winrate) et Fournaise (52,8 %) dominent le contr?le ; Mousquetaire ?vo punish les approches.",
    siege: "M?ta nov. 2026 : Mortier ?vo est le deck S+ du moment (55,6 % en Path of Legends). Tesla ?vo prot?ge efficacement un Arc-X.",
    bridge_spam: "M?ta nov. 2026 : B?lier de combat ?vo (50,5 %) et H?ros ?lectromagicien (58,2 % en forme H?ros) forment le c?ur des listes S+.",
    miner_chip: "M?ta nov. 2026 : F?t ? gobelins ?vo et H?ros Mousquetaire sont les variantes les plus jou?es en chip ; Graveyard + Poison reste en hausse.",
    logbait: "M?ta nov. 2026 : F?t ? gobelins ?vo (49,9 %) et Princesse restent la base du logbait ; La B?che demeure un sort S-tier.",
    lava_air: "M?ta nov. 2026 : Molosse + Ballon reste une menace ; H?ros Ballon et Dragon infernal ?vo (50,9 %) renforcent la pouss?e a?rienne.",
    pekka_control: "M?ta nov. 2026 : P.E.K.K.A est un top card ladder (54,7 %) ; P.E.K.K.A ?vo + H?ros ?lectromagicien transforment la d?fense en contre-pouss?e."
  };

  Object.keys(STRATEGY_GUIDE).forEach(k => {
    STRATEGY_GUIDE[k].attack = ATTACK_NOTES[k] || '';
    STRATEGY_GUIDE[k].meta = META_NOTES[k] || '';
    STRATEGY_GUIDE[k].decks = buildVariantDecks(STRATEGY_GUIDE[k].example, 8);
  });

  const SKILL_NOTES = {
    cycle: "Deck de cycle : vous devez défendre à bas coût et relancer au bon moment. Le deck ne gagne pas tout seul.",
    hog_cycle: "Hog Cycle : votre timing et votre lecture de la défense décident du résultat.",
    beatdown: "Beatdown : choisissez le bon moment pour poser le tank et protégez le soutien.",
    control: "Contrôle : vous gagnez en défendant mieux que l'adversaire, chaque échange compte.",
    siege: "Siège : la précision prime, protégez le bâtiment sans sur-engager.",
    bridge_spam: "Bridge Spam : décidez quand pousser et quand défendre ; l'élixir est tout.",
    miner_chip: "Miner Chip : le Mineur harcèle, mais c'est vous qui choisissez la tour et le moment.",
    logbait: "Logbait : gérez les appâts pour faire dépenser La bûche adverse.",
    lava_air: "Lava / Air : le Molosse tank, vous décidez du soutien et de la vague suivante.",
    pekka_control: "P.E.K.K.A : transformez votre défense en contre-attaque au bon moment."
  };
  const ROLE_WHY = {
    win_condition: "condition de victoire unique : elle finit la tour",
    support: "soutien à distance : élimine les défenses adverses",
    air_defense: "anti-air : indispensable contre Ballon et troupes volantes",
    defense: "défense fiable : arrête les pushes avec avantage d'élixir",
    splash: "dégâts de zone : nettoie les groupes",
    cycle: "cycle : fait tourner le deck et garde la main active",
    spell: "sort : dégage les défenses ou apporte de la valeur",
    building: "bâtiment : fixe et ralentit l'adversaire",
    tank: "tank : encaisse pour le soutien",
    chip: "chip : grappille des dégâts sans engagement",
    reset: "reset : annule l'inferno adverse",
    bait: "appât : force la dépense du sort adverse"
  };
  global.SKILL_NOTES = SKILL_NOTES;
  global.STRATEGY_GUIDE = STRATEGY_GUIDE;
  global.Engine = { key, baseKey, rule, elixir, has, isWC, isSpell, isBuilding, hasAir, normalizeCard, normalizeDeck, synergyPairs, weaknessesFor, archetypes, archLabel, analyzeDeck, analyzeBattles, generateDecks };
})(window);
