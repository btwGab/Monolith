/* Monolith Statistics, 3DS Activity Log diary, Hall of Fame showcase, and completion modal */
import { state, els, nav, uiIcon, renderStarsSvg } from "./state.js";
import {
  apiPost, escapeHtml, showToast, formatDateTime, formatHoursDetailed, formatIsoDateBr,
  getCoverUrl, getGameById, wireCoverImages,
} from "./api.js";

export function pickRandomGame(onlyUnfinished = false) {
  const all = state.library?.games || [];
  const pool = onlyUnfinished ? all.filter((g) => !g.completed) : all;
  const finalPool = pool.length > 0 ? pool : all;
  if (!finalPool.length) {
    showToast("Nenhum jogo na biblioteca para sortear.");
    return;
  }
  const chosen = finalPool[Math.floor(Math.random() * finalPool.length)];
  const announce = () => showToast(`Jogo sorteado: ${chosen.title} (${chosen.consoleShortName})!`, "success");
  window.MonolithAudio?.play("play");
  // A theme may run its own roulette: "page" means it runs on the game page and announces the
  // result at the end, "own" means it also takes care of where the chosen game shows up
  const show = nav.rouletteEffects.reduce((done, start) => done || start(finalPool, chosen, announce), "");
  if (!show) announce();
  if (show !== "own") nav.openGamePage(chosen.id);
}

/* 16-bit theme: bars are made of whole blocks, so each chart picks a round value per block.
   Other themes ignore --blocks and hide the ".stats-key" line. */
const BLOCK_UNITS = [60, 300, 600, 900, 1800, 3600, 7200, 18000, 36000, 72000, 180000, 360000];
function blockUnit(maxSec, maxBlocks) {
  return BLOCK_UNITS.find((u) => maxSec / u <= maxBlocks) || Math.ceil(maxSec / maxBlocks);
}
const blockCount = (sec, unit) => (sec > 0 ? Math.max(1, Math.round(sec / unit)) : 0);
const blockKeyHtml = (unit) => `<div class="stats-key"><i aria-hidden="true"></i>Cada bloco vale ${escapeHtml(formatHoursDetailed(unit))}</div>`;

export function renderHallOfFameSectionHtml() {
  const completedGames = (state.library?.games || [])
    .filter((g) => g.completed)
    .sort((a, b) => (b.completedAt || "").localeCompare(a.completedAt || "") || (b.rating || 0) - (a.rating || 0));

  const totalCompleted = completedGames.length;
  const totalClears = completedGames.reduce((acc, g) => acc + Math.max(1, g.completions || 1), 0);
  const totalHofSec = completedGames.reduce((acc, g) => acc + (g.playtimeSeconds || 0), 0);

  return `
    <div class="hof-banner">
      <div>
        <h2>${uiIcon("trophy-filled", "ui-icon-md ui-icon-gold")} Sua estante</h2>
        <p>Clássicos zerados. Clique em um jogo para abrir, ou marque um jogo como zerado na página dele.</p>
      </div>
      <div class="hof-banner-stats">
        <div class="hof-mini-stat">
          <strong>${totalCompleted}</strong>
          <span>Zerados</span>
        </div>
        <div class="hof-mini-stat">
          <strong>${totalClears}x</strong>
          <span>Conclusões</span>
        </div>
        <div class="hof-mini-stat">
          <strong>${escapeHtml(formatHoursDetailed(totalHofSec))}</strong>
          <span>Horas na estante</span>
        </div>
      </div>
    </div>

    ${
      completedGames.length > 0
        ? `<div class="hof-grid">
            ${completedGames
              .map((g) => {
                const coverUrl = getCoverUrl(g);
                const failed = state.coverLoadFailed.has(`${g.id}:${state.coverVersions[g.id] || g.coverVersion || 0}`);
                const stars = g.rating > 0 ? renderStarsSvg(g.rating) : "";
                return `
                  <article class="hof-card tilt-3d-stage" data-open-game="${g.id}" tabindex="0">
                    <div class="hof-poster tilt-3d-card" data-tilt-3d="14" data-console="${escapeHtml(g.consoleShortName)}" style="--c-grad-1:${g.gradient?.[0] || g.accent}; --c-grad-2:${g.gradient?.[1] || "#14161c"};">
                      ${!failed ? `<img src="${coverUrl}" alt="${escapeHtml(g.title)}" loading="lazy" onerror="this.remove()" />` : ""}
                      <div class="tilt-3d-glare" aria-hidden="true"></div>
                    </div>
                    <div class="hof-card-body">
                      <div>
                        <div class="hof-card-top">
                          <span class="hof-gold-pill">${uiIcon("trophy-filled", "ui-icon-xs ui-icon-gold")} Zerado${g.completions > 1 ? ` ${g.completions}x` : ""}</span>
                          ${stars ? `<span class="hof-stars" title="${g.rating}/5">${stars}</span>` : ""}
                        </div>
                        <div class="hof-card-title" style="margin-top:7px;">${escapeHtml(g.title)}</div>
                        <div class="hof-card-meta" style="margin-top:4px;">
                          <span>${escapeHtml(g.consoleName)}</span>
                          ${g.completedAt ? `<span>• ${escapeHtml(formatIsoDateBr(g.completedAt))}</span>` : ""}
                          ${g.playtimeSeconds >= 60 ? `<span>• ${escapeHtml(formatHoursDetailed(g.playtimeSeconds))}</span>` : ""}
                        </div>
                      </div>
                      ${
                        g.verdict
                          ? `<div class="hof-verdict">“${escapeHtml(g.verdict)}”</div>`
                          : `<div class="hof-card-meta" style="opacity:0.7;">Clique para abrir detalhes ou adicionar sua frase final.</div>`
                      }
                    </div>
                  </article>
                `;
              })
              .join("")}
           </div>`
        : `<div class="stats-panel" style="align-items:center; text-align:center; padding:38px 24px;">
             <img src="/assets/emblem-trophy.svg" alt="" class="hero-emblem" />
             <h3 class="stats-empty-title">Nenhum jogo no Hall da Fama ainda</h3>
             <p class="stats-hero-sub" style="max-width:460px;">
               Abra a página de qualquer jogo que você já zerou e clique em <strong>Marcar zerado</strong> para colocá-lo aqui com data, nota, contador de replays e frase final.
             </p>
             <button type="button" class="btn btn-primary" id="hof-go-library-btn" style="margin-top:6px;">Explorar biblioteca</button>
           </div>`
    }
  `;
}

export function renderHallOfFameView() {
  els.mainCanvas.innerHTML = `
    <div class="stats-page">
      <div class="stats-hero">
        <div>
          <h1 class="icon-heading">${uiIcon("trophy-filled", "ui-icon-lg ui-icon-gold")} <span>Hall da Fama</span></h1>
          <p class="stats-hero-sub">Seus jogos zerados, eternizados com data, horas jogadas e veredito final.</p>
        </div>
        <div class="stats-hero-actions">
          <button type="button" class="btn btn-secondary" id="hof-open-stats-btn">${uiIcon("chart")} Ver estatísticas</button>
          <button type="button" class="btn btn-secondary" id="stats-random-btn">${uiIcon("dice")} Sortear jogo</button>
        </div>
      </div>
      ${renderHallOfFameSectionHtml()}
    </div>
  `;
  wireCoverImages(els.mainCanvas);
  nav.wireCommonActions(els.mainCanvas);
  document.getElementById("hof-open-stats-btn")?.addEventListener("click", () => {
    state.statsSubTab = "overview";
    nav.openMainTab("stats");
  });
  document.getElementById("hof-go-library-btn")?.addEventListener("click", () => nav.openLibraryHome());
  document.getElementById("stats-random-btn")?.addEventListener("click", () => pickRandomGame(true));
}

export function renderStatsView() {
  const games = state.library?.games || [];
  const consoles = state.library?.consoles || [];
  const sessions = state.library?.sessions || [];

  const totalSec = games.reduce((acc, g) => acc + (g.playtimeSeconds || 0), 0);
  const playedGames = games.filter((g) => (g.playtimeSeconds || 0) > 0 || g.lastPlayed);
  const completedCount = games.filter((g) => g.completed).length;
  const totalSessions = sessions.length;
  const longestSession = sessions.reduce((best, s) => (s.durationSec > (best?.durationSec || 0) ? s : best), null);
  const avgSessionSec = totalSessions > 0 ? Math.round(sessions.reduce((a, s) => a + s.durationSec, 0) / totalSessions) : 0;

  // 1. Console playtime breakdown
  const consoleTotals = consoles
    .map((c) => {
      const cg = games.filter((g) => g.consoleId === c.id);
      const sec = cg.reduce((a, g) => a + (g.playtimeSeconds || 0), 0);
      return { ...c, totalSec: sec, gamesCount: cg.length };
    })
    .filter((c) => c.gamesCount > 0 || c.totalSec > 0)
    .sort((a, b) => b.totalSec - a.totalSec || b.gamesCount - a.gamesCount);
  const maxConsoleSec = Math.max(1, ...consoleTotals.map((c) => c.totalSec));

  // 2. Top played games
  const topGames = [...games]
    .filter((g) => (g.playtimeSeconds || 0) > 0)
    .sort((a, b) => (b.playtimeSeconds || 0) - (a.playtimeSeconds || 0))
    .slice(0, 8);

  // 3. 3DS Activity Log: daily buckets (last 14 or 30 days)
  const rangeDays = state.activityRangeDays || 14;
  const now = new Date();
  const dayBuckets = [];
  const dayMap = new Map();
  for (let i = rangeDays - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const bucket = {
      key,
      label: `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`,
      shortDay: String(d.getDate()).padStart(2, "0"),
      isToday: i === 0,
      sec: 0,
      count: 0,
    };
    dayBuckets.push(bucket);
    dayMap.set(key, bucket);
  }

  // Weekday rhythm (0 = Dom ... 6 = Sáb)
  const weekdayNames = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const weekdayTotals = [0, 0, 0, 0, 0, 0, 0];

  for (const s of sessions) {
    const ts = (s.endedAt || s.startedAt || 0) * 1000;
    if (!ts) continue;
    const d = new Date(ts);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const b = dayMap.get(key);
    if (b) {
      b.sec += s.durationSec || 0;
      b.count += 1;
    }
    weekdayTotals[d.getDay()] += s.durationSec || 0;
  }

  const maxDaySec = Math.max(60, ...dayBuckets.map((b) => b.sec));
  const maxWeekdaySec = Math.max(60, ...weekdayTotals);
  const peakWeekdayIdx = weekdayTotals.reduce((best, val, idx, arr) => (val > arr[best] ? idx : best), 0);
  const rangeTotalSec = dayBuckets.reduce((a, b) => a + b.sec, 0);
  const dayUnit = blockUnit(maxDaySec, 10);
  const weekUnit = blockUnit(maxWeekdaySec, 8);
  const gameUnit = blockUnit(topGames[0]?.playtimeSeconds || 60, 24);
  const consoleUnit = blockUnit(maxConsoleSec, 24);

  const overviewHtml = `
    <section class="stats-kpi-grid">
      <div class="stats-kpi-card">
        <div class="stats-kpi-label">Tempo total jogado</div>
        <div class="stats-kpi-value">${escapeHtml(formatHoursDetailed(totalSec))}</div>
        <div class="stats-kpi-foot">${playedGames.length} de ${games.length} jogo(s) iniciados</div>
      </div>
      <div class="stats-kpi-card">
        <div class="stats-kpi-label">Zerados (Hall da Fama)</div>
        <div class="stats-kpi-value">${uiIcon("trophy-filled", "ui-icon-md ui-icon-gold")} ${completedCount}</div>
        <div class="stats-kpi-foot">${games.length > 0 ? Math.round((completedCount / games.length) * 100) : 0}% da coleção concluída</div>
      </div>
      <div class="stats-kpi-card">
        <div class="stats-kpi-label">Sessões registradas</div>
        <div class="stats-kpi-value">${totalSessions}</div>
        <div class="stats-kpi-foot">${totalSessions > 0 ? `Média: ${formatHoursDetailed(avgSessionSec)} / sessão` : "Jogue para iniciar o diário"}</div>
      </div>
      <div class="stats-kpi-card">
        <div class="stats-kpi-label">Maior maratona</div>
        <div class="stats-kpi-value">${longestSession ? escapeHtml(formatHoursDetailed(longestSession.durationSec)) : "—"}</div>
        <div class="stats-kpi-foot">${longestSession && getGameById(longestSession.gameId) ? escapeHtml(getGameById(longestSession.gameId).title) : "Sem sessões registradas"}</div>
      </div>
    </section>

    <!-- 3DS Activity Log Row -->
    <section class="stats-two-col">
      <div class="stats-panel">
        <div class="stats-panel-header">
          <div>
            <h3 class="stats-panel-title">${uiIcon("calendar", "ui-icon-sm")} Diário de atividade</h3>
            <div class="stats-hero-sub" style="margin-top:2px;">
              Últimos ${rangeDays} dias: <strong class="stats-strong">${escapeHtml(formatHoursDetailed(rangeTotalSec))}</strong>
            </div>
          </div>
          <div class="stats-subtabs">
            <button type="button" class="stats-subtab ${rangeDays === 14 ? "active" : ""}" data-activity-range="14">14 dias</button>
            <button type="button" class="stats-subtab ${rangeDays === 30 ? "active" : ""}" data-activity-range="30">30 dias</button>
          </div>
        </div>

        ${blockKeyHtml(dayUnit)}
        <div class="activity-chart-stage">
          ${dayBuckets
            .map((b, idx) => {
              const pct = b.sec > 0 ? Math.max(8, Math.round((b.sec / maxDaySec) * 100)) : 2;
              const showLbl = rangeDays <= 14 || idx % 3 === 0 || b.isToday;
              return `
                <div class="activity-bar-col ${b.isToday ? "today" : ""}" title="${b.label}: ${formatHoursDetailed(b.sec)} (${b.count} sessão/ões)">
                  <div class="activity-bar-track">
                    <div class="activity-bar-fill ${b.sec === 0 ? "zero" : ""}" style="height:${pct}%; --blocks:${blockCount(b.sec, dayUnit)};"></div>
                  </div>
                  <span class="activity-bar-label">${showLbl ? (rangeDays <= 14 ? b.label : b.shortDay) : ""}</span>
                </div>
              `;
            })
            .join("")}
        </div>
      </div>

      <div class="stats-panel">
        <div class="stats-panel-header">
          <div>
            <h3 class="stats-panel-title">${uiIcon("calendar-days", "ui-icon-sm")} Ritmo por dia da semana</h3>
            <div class="stats-hero-sub" style="margin-top:2px;">
              ${weekdayTotals[peakWeekdayIdx] > 0 ? `Seu dia favorito: <strong class="stats-strong">${weekdayNames[peakWeekdayIdx]}</strong>` : "Jogue para descobrir seu ritmo"}
            </div>
          </div>
        </div>
        ${blockKeyHtml(weekUnit)}
        <div class="weekday-bars">
          ${weekdayNames
            .map((name, idx) => {
              const val = weekdayTotals[idx];
              const pct = val > 0 ? Math.max(10, Math.round((val / maxWeekdaySec) * 100)) : 3;
              const isPeak = val > 0 && idx === peakWeekdayIdx;
              return `
                <div class="weekday-col" title="${name}: ${formatHoursDetailed(val)}">
                  <div class="weekday-track">
                    <div class="weekday-fill ${val === 0 ? "zero" : isPeak ? "peak" : ""}" style="height:${pct}%; --blocks:${blockCount(val, weekUnit)};"></div>
                  </div>
                  <span class="weekday-lbl ${isPeak ? "peak" : ""}">${name}</span>
                </div>
              `;
            })
            .join("")}
        </div>
      </div>
    </section>

    <!-- Top Played + Time by Console -->
    <section class="stats-two-col">
      <div class="stats-panel">
        <div class="stats-panel-header">
          <h3 class="stats-panel-title">${uiIcon("flame", "ui-icon-sm")} Mais jogados</h3>
        </div>
        ${
          topGames.length > 0
            ? `${blockKeyHtml(gameUnit)}<div class="top-games-list">
                ${topGames
                  .map((g, idx) => {
                    const coverUrl = getCoverUrl(g);
                    const failed = state.coverLoadFailed.has(`${g.id}:${state.coverVersions[g.id] || g.coverVersion || 0}`);
                    const rankCls = idx === 0 ? "top1" : idx === 1 ? "top2" : idx === 2 ? "top3" : "";
                    return `
                      <div class="top-game-row ${g.completed ? "is-completed" : ""}" data-open-game="${g.id}">
                        <span class="top-game-rank ${rankCls}">#${idx + 1}</span>
                        <span class="top-game-thumb" style="--c-grad-1:${g.gradient?.[0] || g.accent}; --c-grad-2:${g.gradient?.[1] || "#14161c"};">
                          ${!failed ? `<img src="${coverUrl}" alt="" loading="lazy" onerror="this.remove()" />` : escapeHtml(g.consoleShortName.slice(0, 3))}
                        </span>
                        <div class="top-game-info">
                          <div class="top-game-title">${escapeHtml(g.title)} ${g.completed ? uiIcon("trophy-filled", "ui-icon-xs ui-icon-gold") : ""}</div>
                          <div class="top-game-sub">${escapeHtml(g.consoleName)}${g.rating > 0 ? ` • ${uiIcon("star-filled", "ui-icon-xs ui-icon-gold")} ${g.rating}` : ""}</div>
                          <div class="top-game-blocks" style="--blocks:${blockCount(g.playtimeSeconds, gameUnit)}; --pct:${Math.round((g.playtimeSeconds / topGames[0].playtimeSeconds) * 100)}%;"></div>
                        </div>
                        <span class="top-game-hours">${escapeHtml(formatHoursDetailed(g.playtimeSeconds))}</span>
                      </div>
                    `;
                  })
                  .join("")}
               </div>`
            : `<div class="shots-empty">Abra e jogue algum título para o ranking de horas começar a preencher automaticamente!</div>`
        }
      </div>

      <div class="stats-panel">
        <div class="stats-panel-header">
          <h3 class="stats-panel-title">${uiIcon("gamepad", "ui-icon-sm")} Tempo por console</h3>
        </div>
        ${blockKeyHtml(consoleUnit)}
        <div class="console-stat-list">
          ${consoleTotals
            .map((c) => {
              const pct = totalSec > 0 ? Math.round((c.totalSec / totalSec) * 100) : 0;
              const barW = c.totalSec > 0 ? Math.max(4, Math.round((c.totalSec / maxConsoleSec) * 100)) : 0;
              return `
                <div class="console-stat-row">
                  <div class="console-stat-top">
                    <span class="console-stat-name">
                      <span class="sidebar-group-dot" style="--g-color:${c.accent};"></span>
                      ${escapeHtml(c.name)}
                    </span>
                    <span class="console-stat-meta">${escapeHtml(formatHoursDetailed(c.totalSec))} ${pct > 0 ? `(${pct}%)` : ""} • ${c.gamesCount} jogo(s)</span>
                  </div>
                  <div class="console-stat-bar">
                    <div class="console-stat-bar-fill" style="width:${barW}%; background:${c.accent}; --blocks:${blockCount(c.totalSec, consoleUnit)};"></div>
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      </div>
    </section>

    <!-- Recent Sessions Diary -->
    <section class="stats-panel">
      <div class="stats-panel-header">
        <h3 class="stats-panel-title">${uiIcon("clock", "ui-icon-sm")} Histórico de sessões</h3>
        <span class="modal-subtitle">${sessions.length} sessão(ões) gravada(s)</span>
      </div>
      ${
        sessions.length > 0
          ? `<div class="session-diary-list">
              ${sessions
                .slice(0, 25)
                .map((s) => {
                  const g = getGameById(s.gameId);
                  const title = g ? g.title : s.gameId;
                  const cName = g ? g.consoleName : s.consoleId.toUpperCase();
                  return `
                    <div class="session-diary-row" ${g ? `data-open-game="${g.id}"` : ""}>
                      <div>
                        <div class="session-title">${escapeHtml(title)}</div>
                        <div class="session-sub">
                          ${escapeHtml(cName)} • ${escapeHtml(formatDateTime(s.endedAt || s.startedAt))}
                        </div>
                      </div>
                      <span class="top-game-hours">${escapeHtml(formatHoursDetailed(s.durationSec))}</span>
                    </div>
                  `;
                })
                .join("")}
             </div>`
          : `<div class="shots-empty">Suas futuras sessões de jogo serão registradas aqui com data, horário e duração exata.</div>`
      }
    </section>
  `;

  els.mainCanvas.innerHTML = `
    <div class="stats-page">
      <div class="stats-hero">
        <div>
          <h1>Estatísticas</h1>
          <p class="stats-hero-sub">Seu histórico completo de jogatina no Monolith — horas, sessões e clássicos zerados.</p>
        </div>
        <div class="stats-hero-actions">
          <div class="stats-subtabs">
            <button type="button" class="stats-subtab ${state.statsSubTab === "overview" ? "active" : ""}" data-stats-subtab="overview">${uiIcon("chart", "ui-icon-sm")} Visão geral</button>
            <button type="button" class="stats-subtab ${state.statsSubTab === "hof" ? "active" : ""}" data-stats-subtab="hof">${uiIcon("trophy", "ui-icon-sm ui-icon-gold")} Hall da Fama (${completedCount})</button>
          </div>
          <button type="button" class="btn btn-secondary" id="stats-random-btn" title="Sortear um jogo que você ainda não zerou">${uiIcon("dice")} Sortear jogo</button>
        </div>
      </div>

      ${state.statsSubTab === "hof" ? renderHallOfFameSectionHtml() : overviewHtml}
    </div>
  `;

  wireCoverImages(els.mainCanvas);
  nav.wireCommonActions(els.mainCanvas);

  els.mainCanvas.querySelectorAll("[data-stats-subtab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      window.MonolithAudio?.play("tab");
      state.statsSubTab = btn.dataset.statsSubtab;
      renderStatsView();
    });
  });

  els.mainCanvas.querySelectorAll("[data-activity-range]").forEach((btn) => {
    btn.addEventListener("click", () => {
      window.MonolithAudio?.play("toggle");
      state.activityRangeDays = Number(btn.dataset.activityRange) || 14;
      renderStatsView();
    });
  });

  document.getElementById("stats-random-btn")?.addEventListener("click", () => pickRandomGame(true));
  document.getElementById("hof-go-library-btn")?.addEventListener("click", () => nav.openLibraryHome());
}

// ==================== HALL OF FAME MODAL ====================
export function syncHofModalFields() {
  const on = Boolean(els.hofCompletedCheck?.checked);
  els.hofDetailsFields?.classList.toggle("disabled", !on);
  if (els.hofCountVal) els.hofCountVal.textContent = `${state.hofCompletionsDraft}x`;
}

export function openHofModal(gameId) {
  const game = getGameById(gameId);
  if (!game) return;
  window.MonolithAudio?.play("select");
  state.hofGameId = gameId;
  const today = new Date().toISOString().slice(0, 10);
  els.hofModalTitle.innerHTML = `${uiIcon("trophy-filled", "ui-icon-md ui-icon-gold")} <span>${escapeHtml(game.title)}</span>`;
  els.hofCompletedCheck.checked = game.completed ? true : true;
  els.hofDateInput.value = game.completedAt || today;
  state.hofCompletionsDraft = Math.max(1, game.completions || 1);
  els.hofVerdictInput.value = game.verdict || "";
  syncHofModalFields();
  els.hofModal.classList.remove("hidden");
}

export function closeHofModal() {
  els.hofModal.classList.add("hidden");
  state.hofGameId = null;
}

els.hofModalClose?.addEventListener("click", closeHofModal);
els.hofCancelBtn?.addEventListener("click", closeHofModal);
els.hofModal?.addEventListener("click", (e) => {
  if (e.target === els.hofModal) closeHofModal();
});
els.hofCompletedCheck?.addEventListener("change", () => {
  window.MonolithAudio?.play("toggle");
  syncHofModalFields();
});
els.hofCountDec?.addEventListener("click", () => {
  state.hofCompletionsDraft = Math.max(1, state.hofCompletionsDraft - 1);
  syncHofModalFields();
});
els.hofCountInc?.addEventListener("click", () => {
  state.hofCompletionsDraft = Math.min(99, state.hofCompletionsDraft + 1);
  syncHofModalFields();
});
els.hofForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const gid = state.hofGameId;
  if (!gid) return;
  const completed = Boolean(els.hofCompletedCheck.checked);
  try {
    const res = await apiPost("/api/game/meta", {
      gameId: gid,
      completed,
      completedAt: completed ? els.hofDateInput.value : "",
      completions: completed ? state.hofCompletionsDraft : 0,
      verdict: completed ? els.hofVerdictInput.value.trim() : "",
    });
    if (res.library) state.library = res.library;
    closeHofModal();
    window.MonolithAudio?.play("play");
    showToast(completed ? "Adicionado ao Hall da Fama!" : "Removido do Hall da Fama.", "success");
    nav.renderAll();
  } catch (err) {
    showToast(err.message, "error");
  }
});
