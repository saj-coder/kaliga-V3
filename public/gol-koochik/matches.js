(() => {
  'use strict';

  const root = document.getElementById('tournament-public');
  if (!root) return;

  const titleEl = document.getElementById('tournament-public-title');
  const metaEl = document.getElementById('tournament-public-meta');
  const groupsEl = document.getElementById('tournament-public-groups');
  const standingsEl = document.getElementById('tournament-public-standings');
  const scheduleEl = document.getElementById('tournament-public-schedule');
  const championEl = document.getElementById('tournament-champion');

  const fa = value => String(value).replace(/[0-9]/g, n => '۰۱۲۳۴۵۶۷۸۹'[Number(n)]);
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
  })[character]);
  const state = { settings: null, teams: [], matches: [] };

  function teamKey(groupCode, slot) {
    return `${groupCode}${slot}`;
  }

  function teamMap() {
    return new Map(state.teams.map(team => [teamKey(team.group_code, team.slot), team.team_name]));
  }

  function teamNameFromSlot(ref) {
    return teamMap().get(ref) || ref;
  }

  function groupMatches(groupCode) {
    return state.matches.filter(match => match.stage === 'group' && match.group_code === groupCode);
  }

  function isFinished(match) {
    return Number.isInteger(match.home_score) && Number.isInteger(match.away_score);
  }

  function calculateStandings(groupCode) {
    const table = [];
    const map = new Map();

    for (let slot = 1; slot <= 5; slot += 1) {
      const ref = teamKey(groupCode, slot);
      const row = {
        ref,
        name: teamNameFromSlot(ref),
        played: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        goalDifference: 0,
        points: 0
      };
      table.push(row);
      map.set(ref, row);
    }

    groupMatches(groupCode).forEach(match => {
      if (!isFinished(match)) return;
      const home = map.get(match.home_ref);
      const away = map.get(match.away_ref);
      if (!home || !away) return;

      home.played += 1;
      away.played += 1;
      home.goalsFor += match.home_score;
      home.goalsAgainst += match.away_score;
      away.goalsFor += match.away_score;
      away.goalsAgainst += match.home_score;

      if (match.home_score > match.away_score) {
        home.wins += 1;
        away.losses += 1;
        home.points += 3;
      } else if (match.home_score < match.away_score) {
        away.wins += 1;
        home.losses += 1;
        away.points += 3;
      } else {
        home.draws += 1;
        away.draws += 1;
        home.points += 1;
        away.points += 1;
      }
    });

    table.forEach(row => {
      row.goalDifference = row.goalsFor - row.goalsAgainst;
    });

    table.sort((a, b) =>
      b.points - a.points ||
      b.goalDifference - a.goalDifference ||
      b.goalsFor - a.goalsFor ||
      b.wins - a.wins ||
      a.name.localeCompare(b.name, 'fa')
    );

    return table;
  }

  function groupComplete(groupCode) {
    return groupMatches(groupCode).filter(isFinished).length === 10;
  }

  // Preserve the exported scores and winner_side exactly. An explicit winner
  // contradicting a non-draw score must be reviewed before resolving brackets.
  function winnerConflict(match) {
    return isFinished(match) && match.home_score !== match.away_score &&
      ['home', 'away'].includes(match.winner_side) &&
      match.winner_side !== (match.home_score > match.away_score ? 'home' : 'away');
  }

  function winningSide(match) {
    if (!isFinished(match) || winnerConflict(match)) return null;
    if (match.home_score > match.away_score) return 'home';
    if (match.away_score > match.home_score) return 'away';
    return ['home', 'away'].includes(match.winner_side) ? match.winner_side : null;
  }

  function resolveTeam(reference) {
    if (/^[AB][1-5]$/.test(reference)) return teamMap().get(reference) || null;
    const rank = /^RANK:([AB]):([12])$/.exec(reference);
    if (rank) return groupComplete(rank[1]) ? calculateStandings(rank[1])[Number(rank[2])-1]?.name || null : null;
    const link = /^(WIN|LOSE):(\d+)$/.exec(reference);
    if (link) {
      const source = state.matches.find(m => m.match_no === Number(link[2]));
      return source ? (link[1] === 'WIN' ? matchWinner(source) : matchLoser(source)) : null;
    }
    return null;
  }

  function resolveMatchSide(reference) {
    const team = resolveTeam(reference);
    if (team) return team;
    const rank = /^RANK:([AB]):([12])$/.exec(reference);
    if (rank) return `${rank[2] === '1' ? 'اول' : 'دوم'} گروه ${rank[1]}`;
    const link = /^(WIN|LOSE):(\d+)$/.exec(reference);
    if (link) return `${link[1] === 'WIN' ? 'برنده' : 'بازنده'} بازی ${fa(link[2])} (نیازمند تأیید)`;
    return reference;
  }

  function matchWinner(match) {
    const side = winningSide(match);
    return side ? resolveTeam(match[`${side}_ref`]) : null;
  }

  function matchLoser(match) {
    const side = winningSide(match);
    return side ? resolveTeam(match[side === 'home' ? 'away_ref' : 'home_ref']) : null;
  }

  function stageLabel(match) {
    if (match.stage === 'group') return `گروه ${match.group_code}`;
    if (match.stage === 'semifinal') return `نیمه‌نهایی ${fa(match.round_no)}`;
    if (match.stage === 'third_place') return 'رده‌بندی';
    return 'فینال';
  }

  function displayTime(value) {
    if (!value) return 'ساعت اعلام می‌شود';
    return fa(String(value).slice(0, 5));
  }

  function renderGroups() {
    groupsEl.textContent = '';

    ['A', 'B'].forEach(groupCode => {
      const card = document.createElement('article');
      card.className = 'tournament-group-card';
      card.innerHTML = `<div class="tournament-group-title"><strong>گروه ${groupCode}</strong><span>۵ تیم</span></div>`;

      const list = document.createElement('ol');
      state.teams
        .filter(team => team.group_code === groupCode)
        .sort((a, b) => a.slot - b.slot)
        .forEach(team => {
          const item = document.createElement('li');
          item.innerHTML = `<span>${groupCode}${fa(team.slot)}</span><strong>${escapeHtml(team.team_name)}</strong>`;
          list.appendChild(item);
        });

      card.appendChild(list);
      groupsEl.appendChild(card);
    });
  }

  function renderStandingCard(groupCode) {
    const card = document.createElement('article');
    card.className = 'tournament-standing-card';

    const heading = document.createElement('div');
    heading.className = 'tournament-standing-title';
    heading.innerHTML = `<strong>جدول گروه ${groupCode}</strong><span>${groupComplete(groupCode) ? 'نهایی' : 'ناقص'}</span>`;
    card.appendChild(heading);

    const table = document.createElement('div');
    table.className = 'tournament-standing-table';
    table.innerHTML = `
      <div class="tournament-standing-row tournament-standing-header">
        <span>رتبه</span><span>تیم</span><span>بازی</span><span>برد</span><span>مساوی</span><span>باخت</span><span>تفاضل</span><span>امتیاز</span>
      </div>`;

    calculateStandings(groupCode).forEach((row, index) => {
      const line = document.createElement('div');
      line.className = `tournament-standing-row${index < 2 ? ' qualified' : ''}`;
      line.innerHTML = `
        <span>${fa(index + 1)}</span>
        <strong title="${escapeHtml(row.name)}">${escapeHtml(row.name)}</strong>
        <span>${fa(row.played)}</span>
        <span>${fa(row.wins)}</span>
        <span>${fa(row.draws)}</span>
        <span>${fa(row.losses)}</span>
        <span>${fa(row.goalDifference)}</span>
        <b>${fa(row.points)}</b>`;
      table.appendChild(line);
    });

    card.appendChild(table);
    return card;
  }

  function renderStandings() {
    standingsEl.textContent = '';
    standingsEl.appendChild(renderStandingCard('A'));
    standingsEl.appendChild(renderStandingCard('B'));
  }

  function renderSchedule() {
    scheduleEl.textContent = '';

    const sorted = state.matches.slice().sort((a, b) => {
      const aTime = a.match_time || '99:99:99';
      const bTime = b.match_time || '99:99:99';
      return aTime.localeCompare(bTime) || a.match_no - b.match_no;
    });

    sorted.forEach(match => {
      const card = document.createElement('article');
      card.className = `tournament-schedule-card ${match.stage}`;

      const score = isFinished(match)
        ? `<div class="tournament-public-score"><b>${fa(match.home_score)}</b><span>–</span><b>${fa(match.away_score)}</b></div>`
        : '<div class="tournament-public-score pending-score"><span>مقابل</span></div>';

      card.innerHTML = `
        <div class="tournament-schedule-time">
          <strong>${displayTime(match.match_time)}</strong>
          <span>بازی ${fa(match.match_no)}</span>
        </div>
        <div class="tournament-schedule-stage">${stageLabel(match)}</div>
        <div class="tournament-schedule-teams">
          <strong>${escapeHtml(resolveMatchSide(match.home_ref))}</strong>
          ${score}
          <strong>${escapeHtml(resolveMatchSide(match.away_ref))}</strong>
        </div>`;

      if (match.stage !== 'group' && isFinished(match)) {
        const winner = matchWinner(match);
        if (winner || winnerConflict(match) || !resolveTeam(match.home_ref) || !resolveTeam(match.away_ref)) {
          const winnerLine = document.createElement('div');
          winnerLine.className = 'tournament-match-winner';
          winnerLine.textContent = winnerConflict(match)
            ? `تعارض نتیجه و برنده ثبت‌شده: ${resolveMatchSide(match[`${match.winner_side}_ref`])}؛ نیازمند تأیید`
            : (!winner ? 'نام برنده نیازمند تأیید نتیجه مرحله قبل است.'
              : (match.stage === 'third_place' ? `مقام سوم: ${winner}` : `برنده: ${winner}`));
          card.appendChild(winnerLine);
        }
      }

      scheduleEl.appendChild(card);
    });
  }

  function renderChampion() {
    const finalMatch = state.matches.find(match => match.stage === 'final');
    const champion = finalMatch ? matchWinner(finalMatch) : null;

    if (!champion) {
      championEl.classList.add('hidden');
      championEl.textContent = '';
      return;
    }

    championEl.classList.remove('hidden');
    championEl.innerHTML = `<span>🏆 قهرمان مسابقات</span><strong>${escapeHtml(champion)}</strong>`;
  }

  async function load() {
    const notice = document.getElementById('archive-notice');
    try {
      const response = await fetch('./snapshot.json');
      if (!response.ok) throw new Error('snapshot unavailable');
      const data = await response.json();
      if (data.settings?.published !== true) { notice.textContent = 'نتایج رسمی هنوز به آرشیو جدید منتقل نشده‌اند.'; return; }
      if (!Array.isArray(data.teams) || !Array.isArray(data.matches)) throw new Error('invalid snapshot');
      state.settings = data.settings; state.teams = data.teams; state.matches = data.matches;
      if (state.teams.length !== 10 || state.matches.length !== 24 || new Set(state.matches.map(m=>m.match_no)).size !== 24 || new Set(state.teams.map(t=>t.group_code+t.slot)).size !== 10) throw new Error('incomplete snapshot');
      if (!state.teams.every(t=>/^[AB]$/.test(t.group_code) && Number.isInteger(t.slot) && t.slot>=1 && t.slot<=5 && typeof t.team_name==='string')) throw new Error('invalid teams');
      const byNo = new Map(state.matches.map(m=>[m.match_no,m]));
      const validRef = (ref,m) => /^[AB][1-5]$/.test(ref) || /^RANK:[AB]:[12]$/.test(ref) || (/^(WIN|LOSE):\d+$/.test(ref) && byNo.has(Number(ref.split(':')[1])) && Number(ref.split(':')[1]) < m.match_no);
      if (!state.matches.every(m=>Number.isInteger(m.match_no)&&['group','semifinal','third_place','final'].includes(m.stage)&&validRef(m.home_ref,m)&&validRef(m.away_ref,m)&&((m.home_score===null&&m.away_score===null)||(Number.isInteger(m.home_score)&&m.home_score>=0&&Number.isInteger(m.away_score)&&m.away_score>=0)))) throw new Error('invalid matches');
      if (['A','B'].some(g=>groupMatches(g).length!==10) || state.matches.filter(m=>m.stage==='final').length!==1) throw new Error('invalid stages');
      titleEl.textContent = state.settings.event_title;
      metaEl.textContent = `${state.settings.event_date_label} — ${state.settings.venue}`;
      renderGroups(); renderStandings(); renderSchedule(); renderChampion(); root.classList.remove('hidden');
      const conflicts = state.matches.filter(winnerConflict);
      notice.textContent = conflicts.length
        ? `نسخه ثابت نتایج ثبت‌شده؛ تعارض نتیجه و برنده در بازی ${conflicts.map(m => fa(m.match_no)).join('، ')}. تعیین نام تیم‌های مراحل بعد نیازمند تأیید است.`
        : (state.matches.every(isFinished) ? 'نسخه ثابت نتایج ثبت‌شده؛ بدون تغییر آنلاین.' : 'نسخه ثابت اطلاعات ثبت‌شده؛ برخی نتایج هنوز در منبع مشخص نیستند.');
    } catch (error) { notice.textContent = 'آرشیو نتایج در دسترس نیست یا نیاز به بررسی دارد.'; }
  }
  load();
})();
