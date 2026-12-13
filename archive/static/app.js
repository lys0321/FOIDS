const select = selector => document.querySelector(selector);
const work = select('#work');
const dialog = select('#dialog');
const modes = ['可见光', '热像', '双光'];
const roles = {admin: '管理员', reviewer: '复核员', viewer: '观察员', guest: '只读访客'};
const pages = {monitor: '监测大屏', events: '事件中心', tasks: '复核任务', metrics: '效能评估', admin: '系统管理'};
const paths = {
  monitor: 'M3 4h18v13H3z M8 21h8 M12 17v4 M6 11h3l2-4 3 7 2-3h2',
  events: 'M12 3a6 6 0 0 0-6 6v4l-2 4h16l-2-4V9a6 6 0 0 0-6-6 M10 20q2 3 4 0',
  tasks: 'M8 5H4v16h16V5h-4 M8 3h8v4H8z M8 14l3 3 5-6',
  metrics: 'M3 3v18h18 M8 16v-4 M13 16V5 M18 16V9',
  admin: 'M3 6h4m4 0h10M7 4h4v4H7zM3 12h10m4 0h4m-8-2h4v4h-4zM3 18h5m4 0h9M8 16h4v4H8z',
  guide: 'M12 6q-5-4-10-2v15q5-2 10 2 5-4 10-2V4q-5-2-10 2v15',
  full: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  user: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21a8 7 0 0 1 16 0',
  play: 'M6 4v16l13-8z', pause: 'M8 5v14 M16 5v14', prev: 'M5 5v14M19 5v14L8 12z',
  next: 'M19 5v14M5 5v14l11-7z', zone: 'M4 4h4v4H4zM16 16h4v4h-4zM8 6h10v10M6 8v10h10',
  camera: 'M2 5h13v14H2z M15 10l7-4v12l-7-4', arrow: 'M4 12h16m-6-6 6 6-6 6',
  timer: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 7v5l3 2',
  activity: 'M2 12h5l3-8 4 16 3-8h5', close: 'M5 5l14 14M19 5 5 19',
  refresh: 'M20 9A8 8 0 1 0 20 15M20 3v6h-6', down: 'M12 3v12m-5-5 5 5 5-5 M4 16v5h16v-5',
  plus: 'M4 12h16M12 4v16', expand: 'M9 4H4v5m11 11h5v-5M4 4l6 6m10 10-6-6',
};
const icon = name => `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[name]}"/></svg>`;
const logo = `<svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true"><rect width="36" height="36" rx="9" fill="#5ce3c7"/><path d="M7 28 15 7h2l-4 21zm22 0L21 7h-2l4 21zM11 20h14v3H11zm3-7h8v2h-8z" fill="#0a1a24"/></svg>`;
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
const btn = (action, label, symbol, css = '') => `<button type="button" data-act="${action}" class="${css}" title="${label}" aria-label="${label}">${icon(symbol)}</button>`;
const pad = number => String(number).padStart(3, '0');
const options = list => list.map(value => `<option>${esc(value)}</option>`).join('');
const tag = status => `<span class="tag ${status === '已复核' ? 'good' : status === '复核中' ? 'blue' : ''}">${status}</span>`;
let state, clip = '01_0010_0015', condition = '原始亮度', index = 30, showZone = true, speed = 1;
let page = 'monitor', generation = 0, playing = false, timer, toastTimer, taskFilter = '全部';
const record = () => state.clips[clip];
const series = () => record().series[condition];
const starts = () => record().alarms[condition];
const activeReview = () => state.reviews.find(item => item.clip === clip);
const canWork = () => ['admin', 'reviewer'].includes(state.user.role);
const guest = () => state.user.role === 'guest';
const isAdmin = () => state.user.role === 'admin';

async function api(route, body) {
  const response = await fetch('/api/' + route, body === undefined ? {} : {
    method: 'POST', headers: {'Content-Type': 'application/json', 'X-Rail-Client': 'workbench'}, body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : '请检查账号格式、密码长度和其他输入');
  return data;
}

function toast(text) {
  clearTimeout(toastTimer);
  const box = select('#toast');
  box.textContent = text;
  box.hidden = false;
  toastTimer = setTimeout(() => box.hidden = true, 3200);
}

async function refresh() {
  try {
    state = await api('state');
    render();
  } catch (error) {
    stop();
    work.innerHTML = `<div class="notice">工作台加载失败：${esc(error.message)} <button data-act="refresh">重试</button></div>`;
  }
}

function render() {
  stop();
  generation++;
  page = Object.hasOwn(pages, location.hash.slice(1)) ? location.hash.slice(1) : 'monitor';
  select('#top').innerHTML = `<div class="top-inner"><a class="brand" href="#monitor">${logo}轨界哨兵</a>
    <nav>${Object.entries(pages).map(([key, label]) => `<a href="#${key}" class="${page === key ? 'selected' : ''}">${icon(key)}${label}</a>`).join('')}</nav>
    <div class="tools"><a class="plain" href="/plan" target="_blank" title="系统建设方案" aria-label="系统建设方案">${icon('guide')}</a>
      ${btn('full', '切换全屏', 'full', 'plain')}<span class="divider"></span>
      <button data-act="auth" class="account">${icon('user')}${guest() ? (state.setup ? '创建管理员' : '账号登录') : esc(state.user.name)}</button></div></div>`;
  ({monitor, events, tasks, metrics, admin})[page]();
}

function monitor() {
  const current = activeReview();
  const videos = ['可见光', '红外热像'].map((label, position) => `<div class="feed ${position ? 'thermal' : 'visible'}">
    <img alt="${label}录像" class="preview" hidden>
    <svg class="zone" viewBox="40 0 400 320" ${showZone ? '' : 'hidden'}><polygon points="${state.study.zone.map(pair => pair.join(',')).join(' ')}"/></svg>
    <div class="feed-top"><span>${icon('camera')}${label}</span><b>${position ? 'IR' : 'RGB'}-01</b></div>
    <div class="feed-bottom"><span class="timecode"></span><span class="signal"></span></div></div>`).join('');
  work.innerHTML = `<div class="page-head"><div class="row"><h1>双光监测</h1><span class="offline">离线回放</span><span class="site">街面机位 01</span></div>
    <div class="row actions"><select id="clip" aria-label="选择录像片段">${Object.keys(state.clips).map(name => `<option value="${name}" ${name === clip ? 'selected' : ''}>片段 ${name}</option>`).join('')}</select>
    <div class="segments">${['原始亮度','可见光调暗'].map(label => `<button data-condition="${label}" class="${condition === label ? 'on' : ''}">${label}</button>`).join('')}</div>
    <button data-act="zone" aria-pressed="${showZone}" class="${showZone ? 'on' : ''}">${icon('zone')}防护区</button></div></div>
    <div class="board"><div class="left">
      <div class="panel player"><div class="feeds">${videos}<div class="loading" id="loading">正在解码同帧双路录像…</div></div>
      <div class="controls">${btn('prev','上一帧','prev','plain')}${btn('play','播放或暂停','play','play')}${btn('next','下一帧','next','plain')}
        <span id="clock" class="mono"></span><input type="range" min="0" max="${series().length - 1}" value="${index}" aria-label="定位帧" id="seek">
        <select id="speed" aria-label="播放速度">${[0.25,0.5,1,2].map(rate => `<option value="${rate}" ${speed === rate ? 'selected' : ''}>${rate}×</option>`).join('')}</select>
      </div></div>
      ${chart()}
    </div><aside class="right">
      <section class="panel queue"><div class="panel-head"><h2>${icon('events')}事件队列 <small>${state.reviews.length}</small></h2><a href="#events">全部 ${icon('arrow')}</a></div>
        ${state.reviews.map(item => `<button class="event ${item.clip === clip ? 'chosen' : ''}" data-clip="${item.clip}"><span><b>${item.id}</b> 区域占用提示<small>${item.clip}</small></span>${tag(item.status)}</button>`).join('')}
      </section>
      <section class="panel details"><div class="panel-head"><h2>${icon('activity')}判定对照</h2><small id="frame-number" class="mono"></small></div>
        <div class="reading"><span>人工占用区间</span><b>${record().labels.length ? record().labels.map(([start,end]) => `第 ${start}–${end-1} 帧`).join(' / ') : '无占用'}</b></div>
        <div class="judgments"><div class="judgment dim"><span>方法</span><span>当前帧</span><span>首告定位</span></div>
        ${modes.map((mode, modeIndex) => `<div class="judgment"><span><i style="--dot:var(--m${modeIndex})"></i>${mode}</span><span class="decision"></span>${starts()[mode].length ? `<button class="link mono" data-seek="${starts()[mode][0]}">F${pad(starts()[mode][0])} ${icon('arrow')}</button>` : '<span>—</span>'}</div>`).join('')}</div>
        <p class="hint">${explain()}</p>
        ${current ? `<button class="primary stretch" data-review="${current.id}">${current.status === '已复核' ? '查看复核记录' : '查看复核任务'} ${icon('arrow')}</button>` : '<a class="button stretch" href="#metrics">查看对照结果</a>'}
      </section></aside></div>
      <footer>VidLLVIP 公开街面样本 · 虚拟防护区，非铁路现场实测<span>批次 ${state.batch}</span></footer>`;
  select('#clip').onchange = event => switchClip(event.target.value);
  select('#speed').onchange = event => { speed = Number(event.target.value); if (playing) play(); };
  select('#seek').oninput = event => jump(Number(event.target.value));
  select('#plot').onclick = event => {
    const rect = event.currentTarget.getBoundingClientRect();
    jump(Math.floor((event.clientX - rect.left) / rect.width * series().length));
  };
  drawFrame(index);
}

function explain() {
  const labels = record().labels;
  if (!labels.length) return '这是无占用对照片段。对照三种方法，检查是否出现区外告警。';
  const first = starts()['可见光'][0];
  if (first !== undefined && !labels.some(([start,end]) => first >= start && first < end)) {
    return `可见光第 ${first} 帧才告警，已超出标注区间。点击首告帧，对比双光第 ${starts()['双光'][0]} 帧的画面。`;
  }
  return starts()['双光'].length > 1 ? '双光在同一占用区间内有多次告警起点，按一段录像合并为一项复核任务。' : '点击右侧首告帧可定位两路画面。切换到可见光调暗，比较三种方法的首告顺序。';
}

function chart() {
  const rows = series();
  const coords = rows.map((row, number) => `${number / rows.length * 1000},${53 - row[1] / 255 * 52}`).join(' ');
  const bands = modes.map((mode, position) => rows.map((row, number) => row[position+2] ? `<rect fill="var(--m${position})" x="${number * 1000 / rows.length}" y="${61+position*10}" width="${1000/rows.length + .25}" height="5"/>` : '').join('')).join('');
  return `<section class="panel timeline"><div class="panel-head"><h2>${icon('activity')}亮度与告警时段</h2><div class="legend">${modes.map((mode, number) => `<span><i style="--dot:var(--m${number})"></i>${mode}</span>`).join('')}</div></div>
    <div class="graph"><div class="scale"><span>255</span><b id="brightness"></b><span>0</span></div>
    <div class="plot" id="plot"><svg viewBox="0 0 1000 90" preserveAspectRatio="none" aria-label="区内可见光亮度和三种方法的告警时段">
      <defs><linearGradient id="area" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#4de6c3" stop-opacity=".23"/><stop offset="1" stop-color="#4de6c3" stop-opacity="0"/></linearGradient></defs>
      <path d="M0 2H1000M0 28H1000M0 54H1000M0 64H1000M0 74H1000M0 84H1000" stroke="#293745" stroke-width="1"/>
      <polygon points="0,54 ${coords} 1000,54" fill="url(#area)"/><polyline points="${coords}" fill="none" stroke="#5ce3c7" stroke-width="2" vector-effect="non-scaling-stroke"/>${bands}</svg>
      <div id="cursor"></div><div class="ticks">${[0,1,2,3,4,5].map(tick => `<span>${tick}s</span>`).join('')}</div></div></div></section>`;
}

function stop() {
  playing = false;
  clearTimeout(timer);
  const button = select('[data-act="play"]');
  if (button) button.innerHTML = icon('play');
}

function jump(value) {
  stop();
  drawFrame(Math.min(series().length - 1, Math.max(0, value)));
}

function play() {
  clearTimeout(timer);
  playing = true;
  select('[data-act="play"]').innerHTML = icon('pause');
  drawFrame(index >= series().length - 1 ? 0 : index);
}

async function drawFrame(number) {
  const token = ++generation;
  const startTime = performance.now();
  const image = new Image();
  image.src = `/api/frame/${clip}/${number}`;
  try {
    await image.decode();
  } catch {
    if (token !== generation) return;
    stop();
    select('#loading').hidden = false;
    select('#loading').innerHTML = '无法读取双路原片，请检查媒体文件和本机服务。<button data-act="refresh">重试</button>';
    return;
  }
  if (token !== generation) return;
  index = number;
  const row = series()[number];
  const percent = number / (series().length - 1) * 100 + '%';
  select('#loading').hidden = true;
  document.querySelectorAll('.preview').forEach((preview, position) => {
    preview.src = image.src;
    preview.hidden = false;
    preview.style.filter = position === 0 && condition === '可见光调暗' ? `brightness(${state.study.parameters.dim_scale})` : '';
  });
  document.querySelectorAll('.timecode').forEach(label => label.textContent = `00:0${row[0].toFixed(2)}  /  F${pad(number)}`);
  for (const selector of ['.signal', '.decision']) {
    document.querySelectorAll(selector).forEach((label, position) => {
      label.textContent = row[position + 2] ? '告警' : '未告警';
      label.classList.toggle('alarm', Boolean(row[position + 2]));
    });
  }
  select('#frame-number').textContent = `F${pad(number)} / F${pad(series().length - 1)}`;
  select('#brightness').textContent = row[1].toFixed(1);
  select('#clock').textContent = `${row[0].toFixed(2)} / 5.00 s`;
  select('#cursor').style.left = number / series().length * 100 + '%';
  select('#seek').value = number;
  select('#seek').style.setProperty('--progress', percent);
  if (number === series().length - 1) stop();
  if (playing) timer = setTimeout(() => drawFrame(number + 1), Math.max(0, 40 / speed - (performance.now() - startTime)));
}

function switchClip(name) {
  clip = name;
  index = starts()['双光'][0] ?? 0;
  if (page === 'monitor') render();
  else location.hash = 'monitor';
}

function heading(subtitle, extra = '') {
  return `<div class="page-head"><div><h1>${pages[page]}</h1><p>${subtitle}</p></div>
    <div class="row actions">${extra}<button data-act="refresh">${icon('refresh')}刷新</button></div></div>`;
}

function table(headers, rows) {
  return `<div class="scroll"><table><thead><tr>${headers.map(title => `<th>${title}</th>`).join('')}</tr></thead>
    <tbody>${rows.length ? rows.map(cells => `<tr>${cells.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${headers.length}" class="notice">此筛选条件下没有记录</td></tr>`}</tbody></table></div>`;
}

function panel(title, content, extra = '') {
  return `<section class="panel list"><div class="panel-head"><h2>${title}</h2>${extra}</div>${content}</section>`;
}

function events() {
  const rows = state.reviews.map(item => {
    const alarms = state.clips[item.clip].alarms;
    return [`<b>${item.id}</b>`, item.clip, ...Object.values(alarms).map(group => group['双光'].map(number => `F${pad(number)}`).join(' / ')),
      tag(item.status), `<div class="row"><button data-clip="${item.clip}">双光回放</button><button class="on" data-review="${item.id}">任务详情</button></div>`];
  });
  const clips = Object.entries(state.clips).map(([name, data]) => [name, data.labels.length ? '有标注占用' : '无占用对照',
    data.labels.map(([start,end]) => `第 ${start}–${end-1} 帧`).join(' / ') || '—', `${data.series['原始亮度'].length} 帧`, `<button data-clip="${name}">${icon('play')}回放</button>`]);
  work.innerHTML = heading('按原始亮度下出现双光告警的片段建档，同一片段的重复提示合并为一项任务。') +
    panel('区域占用提示', table(['编号','录像片段','双光起点 · 原始','双光起点 · 调暗','复核进度','操作'], rows), `<span class="offline">${rows.length} 条记录</span>`) +
    panel('历史录像', table(['片段','试验类型','人工标签','长度','操作'], clips), '<small>可见光 + 红外热像</small>');
}

function tasks() {
  const filters = ['全部','待领取','复核中','待补证','已复核'];
  if (canWork()) filters.splice(1, 0, '我的任务');
  if (!filters.includes(taskFilter)) taskFilter = '全部';
  const filtered = state.reviews.filter(item => taskFilter === '全部' || item.status === taskFilter ||
    (taskFilter === '我的任务' && item.owner === state.user.name));
  const rows = filtered.map(item => [item.id, item.clip, tag(item.status), guest() ? '登录后可见' : esc(item.owner || '未分配'),
    esc(item.result || '—'), `<div class="row"><button data-clip="${item.clip}">回放</button><button data-review="${item.id}" class="on">${item.status === '已复核' ? '查看记录' : '任务详情'}</button></div>`]);
  work.innerHTML = heading('复核结论只用于本次离线演示，不覆盖原始人工标签或算法输出。',
    guest() ? `<button class="primary" data-act="auth">${state.setup ? '创建管理员' : '登录工作台'}</button>` : '') +
    `<div class="segments filters">${filters.map(filter => `<button data-filter="${filter}" class="${filter === taskFilter ? 'on' : ''}">${filter}</button>`).join('')}</div>` +
    panel('复核任务清单', table(['编号','片段','状态','负责人','复核结论','操作'], rows), `<small>${filtered.length} 项</small>`) +
    `<p class="advice">${canWork() ? '打开任务详情领取任务，再填写判断依据。证据不足请选择「无法判断」，任务将保留在待补证列表。' : '当前为只读模式。复核员可以领取并处理自己的任务，管理员还可以分派任务。'}</p>`;
}

function metrics() {
  const rows = state.summary.map(row => {
    const hits = Number(row['命中事件']), count = Number(row['实际占用事件']);
    return [row['条件'], `<b>${row['方法']}</b>`, `<div class="hit"><div><span style="width:${count ? hits/count*100 : 0}%"></span></div>${count ? `${hits} / ${count}` : '无样本'}</div>`,
      row['漏报事件'], row['区外告警次数'], row['命中事件视频时钟延迟中位数秒'] ? row['命中事件视频时钟延迟中位数秒'] + ' s' : '—'];
  });
  work.innerHTML = heading('同一机位 · 3 段录像 · 2 个标注占用事件 · 1 段无占用对照',
    '<a class="button" href="/api/export/summary">' + icon('down') + '下载汇总表</a>') +
    panel('三种方法对照', table(['试验条件','方法','命中 / 实际占用','漏报数','区外告警次数','录像时钟延迟中位数'], rows), '<span class="offline">离线预试</span>') +
    `<div class="panel finding"><h2>为什么可见光同时有一次漏报和一次区外告警？</h2>
      <p>在数字调暗条件下，片段 01_0010_0015 的人工占用区间为第 8–64 帧。热像和双光于第 22 帧告警，可见光到第 79 帧才告警，已错过标注区间。</p>
      <div class="row actions"><button class="primary" data-example="22">回看第 22 帧 ${icon('arrow')}</button><button data-example="79">回看第 79 帧</button></div></div>
      <p class="advice">数字调暗系数为 ${state.study.parameters.dim_scale}，不等于真实弱光。中位数只计算命中的事件，不能当作现场端到端时延。样本不足以推断铁路现场性能。</p>
      <div class="row actions"><a class="button" href="/api/export/cases">${icon('down')}逐片段记录</a><a class="button" href="/api/export/frames">${icon('down')}逐帧数据</a></div>`;
}

function admin() {
  const accountPanel = isAdmin() ? panel('账号与角色', table(['账号','角色','操作范围'], state.users.map(user => [esc(user.name), roles[user.role],
    {admin:'系统管理、任务分派和复核',reviewer:'领取、提交本人任务',viewer:'只读查看试验与复核记录'}[user.role]])),
    `<button class="primary" data-act="new-user">${icon('plus')}新增账号</button>`) :
    `<div class="panel finding"><h2>${guest() ? '进入管理后台' : '只读配置'}</h2><p>${state.setup ? '本机尚未初始化。请先创建管理员，再为复核员与观察员分配账号。' : '仅管理员可查看账号清单、创建用户、分派任务和查询操作审计。'}</p>
    ${guest() ? `<button class="primary" data-act="auth">${state.setup ? '创建管理员' : '账号登录'}</button>` : ''}</div>`;
  const params = state.study.parameters;
  const config = [['数据来源', 'VidLLVIP · 街面机位 01', '仅离线录像，无在线设备'], ['试验批次', state.batch, '只读结果快照'],
    ['虚拟区域', state.study.zone.map(pair => `(${pair.join(', ')})`).join(' → '), '480 × 320 分析坐标'],
    ['判定参数', `持续 ${params.hold_seconds} s · 亮度分界 ${params.dark_cutoff} · 调暗系数 ${params.dim_scale}`, '修改后应另建试验批次']];
  work.innerHTML = heading('本机工作台 · ' + roles[state.user.role], '<a class="button" href="/plan" target="_blank">' + icon('guide') + '系统建设方案</a>') + accountPanel +
    panel('点位与试验配置', table(['项目','当前值','说明'], config)) + (isAdmin() ? panel('操作审计', table(['时间','操作人','动作','记录'], state.audit.map(entry => [
      esc(entry.timestamp.slice(0,19).replace('T',' ')),esc(entry.actor),esc(entry.action),`<div class="wrap">${esc(entry.detail)}</div>`])), '<small>最近 100 条</small>') : '');
}

function modal(title, content) {
  stop();
  dialog.innerHTML = `<div class="panel-head"><h2 id="dialog-title">${esc(title)}</h2>${btn('close','关闭','close','plain')}</div>
    <div class="modal-body">${content}<div role="alert" id="error"></div></div>`;
  dialog.setAttribute('aria-labelledby','dialog-title');
  if (!dialog.open) dialog.showModal();
  dialog.querySelector('input')?.focus();
}

function auth(create = false) {
  if (!guest() && !create) {
    modal('当前账号', `<p>${esc(state.user.name)} · ${roles[state.user.role]}</p><button class="stretch" data-act="logout">退出登录</button>`);
    return;
  }
  const title = create ? '新增账号' : state.setup ? '创建管理员' : '账号登录';
  modal(title, `<form data-path="${create ? 'users' : state.setup ? 'setup' : 'login'}">
    <p>${state.setup ? '首次使用，请为这台电脑创建唯一管理员。' : create ? '复核员可以领取任务，观察员仅可查看记录。' : '使用管理员分配的账号登录本机工作台。'}</p>
    <label>账号<input name="name" required maxlength="24" minlength="2" placeholder="2–24 位中文、字母、数字、下划线或短横线" autocomplete="username"></label>
    <label>密码<input type="password" name="password" required minlength="8" maxlength="128" placeholder="至少 8 位" autocomplete="${create || state.setup ? 'new-password' : 'current-password'}"></label>
    ${create ? '<label>角色<select name="role"><option value="reviewer">复核员</option><option value="viewer">观察员</option></select></label>' : ''}
    <button class="primary stretch">${title} ${icon('arrow')}</button></form>`);
}

function review(id) {
  const item = state.reviews.find(entry => entry.id === id);
  const path = `data-path="reviews/${id}"`;
  const controls = action => `<input type="hidden" name="action" value="${action}"><input type="hidden" name="version" value="${item.version}">`;
  let content = `<div class="between"><b>${item.clip}</b>${tag(item.status)}</div>
    <p>负责人：${guest() ? '登录后可见' : esc(item.owner || '未分配')}</p>
    <button data-clip="${item.clip}" class="stretch">${icon('play')}查看双光回放</button>`;
  if (item.note) content += `<div class="advice wrap"><b>${esc(item.result)}</b><br>${esc(item.note)}</div>`;
  if (guest()) content += `<p>当前为只读访客。登录后可查看复核记录或处理任务。</p><button class="primary stretch" data-act="auth">${state.setup ? '创建管理员' : '登录工作台'}</button>`;
  if (canWork() && item.status !== '已复核') {
    if (!item.owner) content += `<form ${path}>${controls('claim')}<button class="primary stretch">领取任务</button></form>`;
    if (item.owner === state.user.name) content += `<form ${path}>${controls('review')}
      <label>复核结论<select name="result" required><option value="">请选择</option>${options(['确认占用','误报','无法判断'])}</select></label>
      <label>复核依据<textarea required maxlength="500" rows="3" name="note" placeholder="请记录帧号、可见证据或需要补充的材料"></textarea></label>
      <button class="primary stretch">提交复核</button></form>`;
    if (isAdmin()) {
      const candidates = state.users.filter(user => user.role !== 'viewer' && user.name !== item.owner);
      if (candidates.length) content += `<form ${path}>${controls('assign')}<label>分派给<select name="owner" required><option value="">选择负责人</option>${options(candidates.map(user => user.name))}</select></label><button class="stretch">确认分派</button></form>`;
    }
  }
  modal(id + ' · 复核任务', content);
}

async function submit(path, body) {
  try {
    await api(path, body);
    dialog.close();
    await refresh();
    toast(({setup:'管理员已创建并登录', login:'已登录工作台', logout:'已退出登录', users:'已创建账号'})[path] || '复核任务已更新');
    if (body.action === 'claim') review(path.split('/')[1]);
  } catch (error) {
    if (dialog.open) select('#error').textContent = error.message;
    else toast(error.message);
  }
}

dialog.onsubmit = async event => {
  event.preventDefault();
  const form = event.target;
  const data = Object.fromEntries(new FormData(form));
  if ('version' in data) data.version = Number(data.version);
  const button = form.querySelector('button');
  button.disabled = true;
  await submit(form.dataset.path, data);
  button.disabled = false;
};
dialog.onclose = () => { if (!dialog.open) dialog.innerHTML = ''; };

document.addEventListener('click', async event => {
  const target = event.target.closest('button');
  if (!target || target.disabled) return;
  const data = target.dataset;
  if (data.condition) { condition = data.condition; render(); }
  if (data.clip) { dialog.close(); switchClip(data.clip); }
  if (data.review) review(data.review);
  if (data.seek) jump(Number(data.seek));
  if (data.filter) { taskFilter = data.filter; tasks(); }
  if (data.example) { condition = '可见光调暗'; clip = '01_0010_0015'; index = Number(data.example); location.hash = 'monitor'; }
  switch (data.act) {
    case 'zone':
      showZone = !showZone;
      target.setAttribute('aria-pressed', String(showZone));
      target.classList.toggle('on', showZone);
      document.querySelectorAll('.zone').forEach(area => area.toggleAttribute('hidden', !showZone));
      break;
    case 'prev': jump(index - 1); break;
    case 'next': jump(index + 1); break;
    case 'play': playing ? stop() : play(); break;
    case 'full':
      try { document.fullscreenElement ? await document.exitFullscreen() : await document.documentElement.requestFullscreen(); }
      catch { toast('当前窗口不支持全屏，请在浏览器中打开'); }
      break;
    case 'refresh': await refresh(); break;
    case 'close': dialog.close(); break;
    case 'auth': auth(); break;
    case 'new-user': auth(true); break;
    case 'logout': await submit('logout', {}); break;
  }
});
window.addEventListener('hashchange', () => {
  dialog.close();
  if (state) render();
  window.scrollTo(0, 0);
});
window.addEventListener('keydown', event => {
  if (dialog.open || !state || page !== 'monitor' || event.target !== document.body) return;
  if (event.code === 'Space') { event.preventDefault(); playing ? stop() : play(); }
  if (event.code === 'ArrowLeft') jump(index - 1);
  if (event.code === 'ArrowRight') jump(index + 1);
});
refresh();
