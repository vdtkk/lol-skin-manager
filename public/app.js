const state = {
  version: '14.24.1',
  champions: [],
  selectedChampId: 'Yasuo',
  champDetailCache: {},
  selectedSkin: null,
  champSearch: '',
  roleFilter: 'all',
  skinSearch: '',
  ownedOnly: false,
  collectionFilter: 'owned',
  collectionSearch: '',
  owned: new Set(),
  favorites: new Set(),
  equipped: {},
  skinNames: {},
  demoMode: false
};

function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add('hidden'), 2200);
}

// ---------- LOADOUT PERSISTENCE ----------
async function loadLoadout() {
  try {
    const res = await fetch('/api/loadout');
    const data = await res.json();
    state.owned = new Set(data.owned || []);
    state.favorites = new Set(data.favorites || []);
    state.equipped = data.equipped || {};
    state.skinNames = data.skinNames || {};
  } catch {}
  document.getElementById('owned-badge').textContent = state.owned.size;
}

async function saveLoadout() {
  document.getElementById('owned-badge').textContent = state.owned.size;
  try {
    await fetch('/api/loadout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        owned: [...state.owned],
        favorites: [...state.favorites],
        equipped: state.equipped,
        skinNames: state.skinNames
      })
    });
  } catch {}
}

// ---------- DATA DRAGON ----------
async function initDataDragon() {
  try {
    const vRes = await fetch('https://ddragon.leagueoflegends.com/api/versions.json');
    const versions = await vRes.json();
    if (versions && versions[0]) state.version = versions[0];
  } catch {}

  document.getElementById('patch-badge').textContent = `Yama ${state.version}`;

  try {
    const cRes = await fetch(`https://ddragon.leagueoflegends.com/cdn/${state.version}/data/tr_TR/champion.json`);
    const cData = await cRes.json();
    state.champions = Object.values(cData.data).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
    renderChampionList();
    selectChampion(state.selectedChampId);
  } catch {
    document.getElementById('champ-list').innerHTML =
      `<p style="font-size:12px;color:var(--red);">Data Dragon'a bağlanılamadı. İnternet bağlantını kontrol et.</p>`;
  }
}

function getOwnedCountForChamp(champId) {
  const prefix = `${champId}_`;
  let count = 0;
  state.owned.forEach((k) => {
    if (k.startsWith(prefix)) count++;
  });
  return count;
}

function renderChampionList() {
  const q = state.champSearch.trim().toLowerCase();
  const filtered = state.champions.filter((c) => {
    if (state.roleFilter !== 'all' && !(c.tags || []).includes(state.roleFilter)) return false;
    if (state.ownedOnly && getOwnedCountForChamp(c.id) === 0) return false;
    if (q && !c.name.toLowerCase().includes(q) && !c.id.toLowerCase().includes(q)) return false;
    return true;
  });

  document.getElementById('champ-count').textContent = filtered.length;
  const listEl = document.getElementById('champ-list');
  if (filtered.length === 0) {
    listEl.innerHTML = `<p style="font-size:12px;color:var(--muted);padding:8px;">Eşleşen şampiyon bulunamadı.</p>`;
    return;
  }

  listEl.innerHTML = filtered
    .map((c) => {
      const icon = `https://ddragon.leagueoflegends.com/cdn/${state.version}/img/champion/${c.id}.png`;
      const ownedCount = getOwnedCountForChamp(c.id);
      return `
        <div class="champ-item ${c.id === state.selectedChampId ? 'active' : ''}" data-id="${c.id}">
          <img src="${icon}" alt="${c.name}" loading="lazy" />
          <div style="flex:1;min-width:0;">
            <div class="name">${c.name}</div>
            <div class="sub">${c.title}</div>
          </div>
          ${ownedCount > 0 ? `<span style="font-size:11px;color:var(--green);font-weight:600;">${ownedCount}</span>` : ''}
        </div>
      `;
    })
    .join('');

  listEl.querySelectorAll('.champ-item').forEach((el) => {
    el.addEventListener('click', () => selectChampion(el.dataset.id));
  });
}

async function selectChampion(champId, preferredSkinNum = null) {
  state.selectedChampId = champId;
  renderChampionList();

  if (!state.champDetailCache[champId]) {
    document.getElementById('selected-champ-header').textContent = 'Kostümler yükleniyor...';
    try {
      const res = await fetch(`https://ddragon.leagueoflegends.com/cdn/${state.version}/data/tr_TR/champion/${champId}.json`);
      const json = await res.json();
      state.champDetailCache[champId] = json.data[champId];
    } catch {
      return;
    }
  }

  const champ = state.champDetailCache[champId];
  if (preferredSkinNum !== null) {
    state.selectedSkin = champ.skins.find((s) => s.num === preferredSkinNum) || champ.skins[0];
  } else {
    state.selectedSkin = champ.skins[0];
  }
  renderSkins(champ);
  renderPreview(champ, state.selectedSkin);
}

function skinKey(champId, skinNum) {
  return `${champId}_${skinNum}`;
}

function renderSkins(champ) {
  const q = state.skinSearch.trim().toLowerCase();
  const skins = champ.skins.filter((s) => {
    const key = skinKey(champ.id, s.num);
    if (state.ownedOnly && !state.owned.has(key)) return false;
    const label = s.num === 0 ? `Klasik ${champ.name}` : s.name;
    return !q || label.toLowerCase().includes(q);
  });

  document.getElementById('selected-champ-header').textContent = `${champ.name} — ${champ.title}`;
  document.getElementById('skin-count').textContent = `${skins.length} kostüm`;

  const grid = document.getElementById('skin-grid');
  if (skins.length === 0) {
    grid.innerHTML = `<p style="font-size:12px;color:var(--muted);grid-column:1/-1;">Bu filtreye uyan kostüm yok.</p>`;
    return;
  }

  grid.innerHTML = skins
    .map((s) => {
      const key = skinKey(champ.id, s.num);
      const label = s.num === 0 ? `Klasik ${champ.name}` : s.name;
      const splash = `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${champ.id}_${s.num}.jpg`;
      const isEquipped = state.equipped[champ.id] === key;
      const isActive = state.selectedSkin && state.selectedSkin.num === s.num;
      return `
        <div class="skin-card ${isActive ? 'active' : ''}" data-num="${s.num}">
          <img src="${splash}" alt="${label}" loading="lazy" />
          <div class="meta">
            <span class="title" title="${label}">${label}</span>
            <span style="font-size:11px;color:${isEquipped ? 'var(--green)' : 'var(--muted)'};">
              ${isEquipped ? 'Aktif' : state.owned.has(key) ? '✓' : ''}
            </span>
          </div>
        </div>
      `;
    })
    .join('');

  grid.querySelectorAll('.skin-card').forEach((card) => {
    card.addEventListener('click', () => {
      const num = Number(card.dataset.num);
      state.selectedSkin = champ.skins.find((s) => s.num === num);
      renderSkins(champ);
      renderPreview(champ, state.selectedSkin);
    });
  });
}

function renderPreview(champ, skin) {
  if (!champ || !skin) return;
  const key = skinKey(champ.id, skin.num);
  const label = skin.num === 0 ? `Klasik ${champ.name}` : skin.name;
  const splash = `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${champ.id}_${skin.num}.jpg`;
  const isOwned = state.owned.has(key);
  const isFav = state.favorites.has(key);
  const isEquipped = state.equipped[champ.id] === key;

  const box = document.getElementById('preview-box');
  box.innerHTML = `
    <img class="preview-img" src="${splash}" alt="${label}" />
    <div style="margin-top:12px;">
      <strong style="font-size:15px;color:var(--gold-bright);display:block;">${label}</strong>
      <span style="font-size:12px;color:var(--muted);">${champ.name} · ${(champ.tags || []).join(', ')}${skin.chromas ? ' · Chroma Destekli' : ''}</span>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:14px;">
      <button id="btn-equip" class="btn ${isEquipped ? 'success' : 'primary'}" style="grid-column:1/-1;">
        ${isEquipped ? '✓ Aktif Loadout Seçili' : 'Aktif Loadout Olarak Seç'}
      </button>
      <button id="btn-owned" class="btn">${isOwned ? 'Koleksiyondan Çıkar' : '+ Koleksiyona Ekle'}</button>
      <button id="btn-fav" class="btn">${isFav ? '★ Favoride' : '☆ Favorile'}</button>
    </div>
  `;

  document.getElementById('btn-equip').onclick = async () => {
    state.equipped[champ.id] = key;
    state.owned.add(key);
    await saveLoadout();
    renderSkins(champ);
    renderPreview(champ, skin);
    toast(`${label} aktif loadout kaydedildi.`);
  };

  document.getElementById('btn-owned').onclick = async () => {
    if (state.owned.has(key)) {
      state.owned.delete(key);
      if (state.equipped[champ.id] === key) delete state.equipped[champ.id];
    } else {
      state.owned.add(key);
    }
    await saveLoadout();
    renderSkins(champ);
    renderPreview(champ, skin);
  };

  document.getElementById('btn-fav').onclick = async () => {
    if (state.favorites.has(key)) state.favorites.delete(key);
    else state.favorites.add(key);
    await saveLoadout();
    renderPreview(champ, skin);
  };
}

function renderCollection() {
  document.getElementById('col-owned').textContent = state.owned.size;
  document.getElementById('col-fav').textContent = state.favorites.size;
  const equippedEntries = Object.entries(state.equipped);
  document.getElementById('col-equipped').textContent = equippedEntries.length;

  let keys = [];
  if (state.collectionFilter === 'owned') {
    keys = [...state.owned];
  } else if (state.collectionFilter === 'favorites') {
    keys = [...state.favorites];
  } else {
    keys = equippedEntries.map(([, key]) => key);
  }

  const q = state.collectionSearch.trim().toLowerCase();
  const items = keys
    .map((key) => {
      const lastUnderscore = key.lastIndexOf('_');
      const champId = lastUnderscore > 0 ? key.slice(0, lastUnderscore) : key;
      const skinNum = lastUnderscore > 0 ? Number(key.slice(lastUnderscore + 1)) : 0;
      const champObj = state.champions.find((c) => c.id === champId);
      const champName = champObj ? champObj.name : champId;
      const skinLabel = state.skinNames[key] || (skinNum === 0 ? `Klasik ${champName}` : `${champName} #${skinNum}`);
      return { key, champId, champName, skinNum, skinLabel };
    })
    .filter((item) => {
      if (!q) return true;
      return (
        item.skinLabel.toLowerCase().includes(q) ||
        item.champName.toLowerCase().includes(q) ||
        item.champId.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => a.champName.localeCompare(b.champName, 'tr') || a.skinNum - b.skinNum);

  const grid = document.getElementById('loadout-grid');
  if (items.length === 0) {
    const emptyMsg =
      state.collectionFilter === 'owned'
        ? 'Henüz sahip olunan kostüm yok. Katalog sekmesinden "İstemciden Skinleri Oku (LCU)" butonuna tıkla.'
        : state.collectionFilter === 'favorites'
        ? 'Henüz favori kostüm eklenmedi.'
        : 'Henüz aktif loadout seçilmedi.';
    grid.innerHTML = `<p style="font-size:12px;color:var(--muted);grid-column:1/-1;">${emptyMsg}</p>`;
    return;
  }

  grid.innerHTML = items
    .map((item) => {
      const splash = `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${item.key}.jpg`;
      const isEquipped = state.equipped[item.champId] === item.key;
      const isFav = state.favorites.has(item.key);
      return `
        <div class="skin-card" data-champ="${item.champId}" data-num="${item.skinNum}">
          <img src="${splash}" alt="${item.skinLabel}" loading="lazy" />
          <div class="meta">
            <span class="title" title="${item.skinLabel}">${item.skinLabel}</span>
            <span style="font-size:11px;color:${isEquipped ? 'var(--green)' : 'var(--muted)'};">
              ${isEquipped ? 'Aktif' : isFav ? '★' : item.champName}
            </span>
          </div>
        </div>
      `;
    })
    .join('');

  grid.querySelectorAll('.skin-card').forEach((card) => {
    card.addEventListener('click', () => {
      switchTab('catalog');
      selectChampion(card.dataset.champ, Number(card.dataset.num));
    });
  });
}

// ---------- LIVE CLIENT DATA (127.0.0.1:2999) ----------
function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function getDemoGameData() {
  const t = 1124 + Math.floor((Date.now() / 1000) % 600);
  return {
    activePlayer: {
      riotIdGameName: 'DemoOyuncu',
      level: 13,
      currentGold: 2450
    },
    gameData: { gameTime: t },
    allPlayers: [
      { team: 'ORDER', riotIdGameName: 'DemoOyuncu', championName: 'Yasuo', level: 13, scores: { kills: 8, deaths: 2, assists: 6, creepScore: 164, wardScore: 22 } },
      { team: 'ORDER', riotIdGameName: 'OrmanciTR', championName: 'Lee Sin', level: 12, scores: { kills: 5, deaths: 3, assists: 9, creepScore: 132, wardScore: 28 } },
      { team: 'ORDER', riotIdGameName: 'DestekPro', championName: 'Thresh', level: 10, scores: { kills: 1, deaths: 4, assists: 14, creepScore: 34, wardScore: 46 } },
      { team: 'CHAOS', riotIdGameName: 'RakipMid', championName: 'Zed', level: 12, scores: { kills: 6, deaths: 5, assists: 3, creepScore: 149, wardScore: 15 } },
      { team: 'CHAOS', riotIdGameName: 'RakipADC', championName: 'Jinx', level: 12, scores: { kills: 4, deaths: 4, assists: 5, creepScore: 171, wardScore: 18 } }
    ]
  };
}

function renderLiveData(data, isDemo) {
  const badge = document.getElementById('live-status-badge');
  const statusText = document.getElementById('live-status-text');
  badge.className = 'badge';
  badge.innerHTML = `<span class="dot"></span>${isDemo ? 'Demo Modu Aktif' : 'Canlı Maç Bağlı (127.0.0.1:2999)'}`;
  statusText.textContent = isDemo
    ? 'Demo verisi gösteriliyor. Gerçek maça girdiğinde Demo Modunu kapatıp canlı veriyi izleyebilirsin.'
    : 'Riot Live Client Data API üzerinden gerçek zamanlı maç verisi alınıyor.';

  const active = data.activePlayer || {};
  const players = data.allPlayers || [];
  const gameTime = (data.gameData && data.gameData.gameTime) || 0;
  const mins = Math.max(1, gameTime / 60);

  const me = players.find((p) =>
    p.riotIdGameName === active.riotIdGameName || p.summonerName === active.summonerName
  ) || players[0];

  const sc = (me && me.scores) || { kills: 0, deaths: 0, assists: 0, creepScore: 0, wardScore: 0 };
  const ratio = ((sc.kills + sc.assists) / Math.max(1, sc.deaths)).toFixed(2);

  document.getElementById('live-player').textContent = `${active.riotIdGameName || active.summonerName || 'Oyuncu'} (${me ? me.championName : '—'})`;
  document.getElementById('live-time').textContent = `Maç Süresi: ${formatTime(gameTime)}`;
  document.getElementById('live-kda').textContent = `${sc.kills} / ${sc.deaths} / ${sc.assists}`;
  document.getElementById('live-kda-ratio').textContent = `KDA Oranı: ${ratio}`;
  document.getElementById('live-cs').textContent = sc.creepScore;
  document.getElementById('live-cspm').textContent = `${(sc.creepScore / mins).toFixed(1)} CS/dk`;
  document.getElementById('live-gold').textContent = Math.round(active.currentGold || 0).toLocaleString('tr-TR');
  document.getElementById('live-level').textContent = `Seviye ${active.level || 1} · Görüş: ${Math.round(sc.wardScore || 0)}`;

  document.getElementById('scoreboard-body').innerHTML = players
    .map((p) => {
      const s = p.scores || {};
      const teamLabel = p.team === 'ORDER' ? 'Mavi' : 'Kırmızı';
      const teamColor = p.team === 'ORDER' ? 'var(--cyan)' : 'var(--red)';
      return `
        <tr>
          <td style="color:${teamColor};font-weight:600;">${teamLabel}</td>
          <td>${p.riotIdGameName || p.summonerName || '—'}</td>
          <td>${p.championName}</td>
          <td>${p.level}</td>
          <td>${s.kills || 0} / ${s.deaths || 0} / ${s.assists || 0}</td>
          <td>${s.creepScore || 0}</td>
          <td>${Math.round(s.wardScore || 0)}</td>
        </tr>
      `;
    })
    .join('');
}

async function pollLive() {
  if (state.demoMode) {
    renderLiveData(getDemoGameData(), true);
    return;
  }

  try {
    const res = await fetch('/api/live');
    const json = await res.json();
    if (json.connected && json.data) {
      renderLiveData(json.data, false);
    } else {
      const badge = document.getElementById('live-status-badge');
      badge.className = 'badge offline';
      badge.innerHTML = `<span class="dot offline"></span>Maç Bekleniyor (127.0.0.1:2999)`;
      document.getElementById('live-status-text').textContent = json.reason || 'Aktif LoL maçı algılanmadı.';
    }
  } catch {}
}

// ---------- TABS & CONTROLS ----------
function switchTab(tab) {
  ['catalog', 'collection', 'live'].forEach((t) => {
    document.getElementById('tab-' + t).classList.toggle('hidden', t !== tab);
  });
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
  if (tab === 'collection') renderCollection();
  if (tab === 'live') pollLive();
}

document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

document.getElementById('champ-search').addEventListener('input', (e) => {
  state.champSearch = e.target.value;
  renderChampionList();
});

document.getElementById('role-filter').addEventListener('change', (e) => {
  state.roleFilter = e.target.value;
  renderChampionList();
});

document.getElementById('skin-search').addEventListener('input', (e) => {
  state.skinSearch = e.target.value;
  const champ = state.champDetailCache[state.selectedChampId];
  if (champ) renderSkins(champ);
});

document.getElementById('btn-demo-mode').addEventListener('click', (e) => {
  state.demoMode = !state.demoMode;
  e.target.textContent = state.demoMode ? 'Demo Modunu Kapat' : 'Demo Modunu Aç';
  pollLive();
});

document.getElementById('btn-refresh-live').addEventListener('click', pollLive);

async function syncSkinsFromLCU() {
  const pathInput = document.getElementById('lol-path-input');
  const statusEl = document.getElementById('lcu-status');
  const lolPath = (pathInput.value || 'C:\\Riot Games\\League of Legends').trim();

  statusEl.textContent = 'League Client okunuyor...';
  try {
    const res = await fetch(`/api/lcu/skins?path=${encodeURIComponent(lolPath)}`);
    const json = await res.json();
    if (!json.connected) {
      statusEl.textContent = json.reason || 'Bağlanılamadı';
      toast(json.reason || 'League Client açık değil.');
      return;
    }

    // Map numeric champion key -> Data Dragon champion id
    const keyToChampId = {};
    state.champions.forEach((c) => {
      keyToChampId[String(c.key)] = c.id;
    });

    let imported = 0;
    (json.ownedSkins || []).forEach((s) => {
      const champId = keyToChampId[s.championKey];
      if (champId) {
        const key = `${champId}_${s.skinNum}`;
        state.owned.add(key);
        if (s.name) state.skinNames[key] = s.name;
        imported++;
      }
    });

    await saveLoadout();
    renderChampionList();
    const champ = state.champDetailCache[state.selectedChampId];
    if (champ) renderSkins(champ);
    state.collectionFilter = 'owned';
    renderCollection();

    const who = json.summoner && json.summoner.name ? json.summoner.name : 'Hesap';
    statusEl.textContent = `${who}: ${imported} kostüm senkronize edildi`;
    toast(`${who} hesabından ${imported} kostüm okundu! Koleksiyon sekmesinde listeleniyor.`);
    switchTab('collection');
  } catch {
    statusEl.textContent = 'Sunucu hatası';
    toast('LCU okunurken hata oluştu.');
  }
}

document.getElementById('btn-sync-lcu').addEventListener('click', syncSkinsFromLCU);

document.getElementById('btn-owned-only').addEventListener('click', (e) => {
  state.ownedOnly = !state.ownedOnly;
  e.target.classList.toggle('primary', state.ownedOnly);
  renderChampionList();
  const champ = state.champDetailCache[state.selectedChampId];
  if (champ) renderSkins(champ);
});

document.querySelectorAll('.col-filter-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.collectionFilter = btn.dataset.colFilter;
    document.querySelectorAll('.col-filter-btn').forEach((b) => {
      b.classList.toggle('primary', b.dataset.colFilter === state.collectionFilter);
    });
    renderCollection();
  });
});

document.getElementById('collection-search').addEventListener('input', (e) => {
  state.collectionSearch = e.target.value;
  renderCollection();
});

// ---------- INIT ----------
loadLoadout().then(initDataDragon);
setInterval(pollLive, 2000);
