// 构建《中华历史八册》静态网站：读取 *_src 数据，生成根目录下的 HTML 文件。
// 用法：node _src/build.mjs          （重新生成）
//       node _src/build.mjs --check  （只校验数据，不写文件）
import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dynastySong, changeReasons, studyTips, quiz as curatedQuiz, dynastyTable } from './data.mjs';
import { buildQuizBank, quickLabels } from './quiz.mjs';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(SRC, '..');
const CHECK_ONLY = process.argv.includes('--check');

const vols = [];
for (let i = 1; i <= 8; i++) {
  const mod = await import(`./vol${i}.mjs`);
  vols.push({ ...mod.default, num: i, slug: `vol-${i}.html` });
}
const { bank: quizBank, errors: quizErrors } = buildQuizBank(vols, curatedQuiz);
const cnNums = ['一', '二', '三', '四', '五', '六', '七', '八'];
const palette = ['#a23e2b', '#2d6c5c', '#7d5d1d', '#3e5f96', '#8c4360', '#5d6f2f', '#5c4ca0', '#94561d'];

/* ---------- 小工具 ---------- */
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const arrow = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
const clock = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
const searchIcon = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/></svg>';
const themeIcons = {
  moon: '<svg class="icon icon-moon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"/></svg>',
  sun: '<svg class="icon icon-sun" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>'
};

const uniqPeople = (v) => new Set(v.chapters.flatMap((c) => c.people.map((p) => p.name))).size;
const eventCount = (v) => v.chapters.reduce((n, c) => n + c.events.length, 0);
const totalLessons = vols.reduce((n, v) => n + v.chapters.length, 0);
const totalPeople = new Set(vols.flatMap((v) => v.chapters.flatMap((c) => c.people.map((p) => p.name)))).size;
const totalEvents = vols.reduce((n, v) => n + eventCount(v), 0);

/* ---------- 数据校验 ---------- */
const errors = [...quizErrors];
const must = (cond, msg) => { if (!cond) errors.push(msg); };
const chapterIds = new Set();
const anchored = new Map();
for (const v of vols) {
  must(v.title && v.period && v.span && v.blurb && v.intro, `第 ${v.num} 册缺少基本信息`);
  must(Array.isArray(v.goals) && v.goals.length >= 2, `第 ${v.num} 册缺少学习目标`);
  must(Array.isArray(v.chapters) && v.chapters.length > 0, `第 ${v.num} 册没有章节`);
  for (const c of v.chapters) {
    must(/^[a-z0-9-]+$/.test(c.id), `章节 id 不合法：${v.num}/${c.id}`);
    must(!chapterIds.has(c.id), `章节 id 重复：${c.id}`);
    chapterIds.add(c.id);
    anchored.set(`${v.num}/${c.id}`, c);
    for (const k of ['id', 'name', 'subtitle', 'dates', 'lede', 'think']) must(c[k], `第 ${v.num} 册 ${c.id} 缺少 ${k}`);
    for (const k of ['facts', 'story', 'people', 'events']) must(Array.isArray(c[k]) && c[k].length > 0, `第 ${v.num} 册 ${c.id} 的 ${k} 为空`);
    for (const f of c.facts) must(Array.isArray(f) && f.length === 2 && f[0] && f[1], `facts 格式错误：${c.id}`);
    for (const p of c.people) must(p.name && p.role && p.text, `人物信息不全：${c.id}`);
    for (const e of c.events) must(e.date && e.title && e.text, `大事记信息不全：${c.id}`);
    must(c.think.q && c.think.a, `想一想信息不全：${c.id}`);
    if (c.quick) must(c.quick.founder && c.quick.capital && c.quick.endCause, `quick 信息不全：${c.id}`);
    if (c.transition) must(c.transition.title && c.transition.headline && Array.isArray(c.transition.chain) && c.transition.chain.length >= 2 && c.transition.text, `transition 信息不全：${c.id}`);
    if (c.bridge) must(typeof c.bridge === 'string', `bridge 格式错误：${c.id}`);
  }
}
for (const d of dynastyTable) {
  must(anchored.has(`${d.vol}/${d.anchor}`), `速查表链接不到章节：${d.name} → ${d.vol}/${d.anchor}`);
  for (const k of ['name', 'dates', 'founder', 'capital', 'end', 'why']) must(d[k], `速查表 ${d.name} 缺 ${k}`);
}
if (errors.length) {
  console.error('✗ 数据校验未通过：');
  for (const e of errors) console.error('  - ' + e);
  process.exit(1);
}
console.log(`✓ 数据校验通过：${vols.length} 册 / ${totalLessons} 课 / ${totalPeople} 位人物 / ${totalEvents} 件大事 / ${quizBank.total} 道题 / ${dynastyTable.length} 条速查`);
if (CHECK_ONLY) process.exit(0);

/* ---------- 共享布局 ---------- */
const NAV = [
  { key: 'home', href: 'index.html', label: '首页' },
  { key: 'books', href: 'index.html#books', label: '八册目录' },
  { key: 'dynasties', href: 'dynasties.html', label: '朝代速查' },
  { key: 'timeline', href: 'timeline.html', label: '历史长河' },
  { key: 'quiz', href: 'quiz.html', label: '闯关小测' }
];

const themeBoot = '<script>(function(){try{var t=localStorage.getItem("zgjs-theme");if(t!=="dark"&&t!=="light"){t=window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";}document.documentElement.dataset.theme=t;}catch(e){document.documentElement.dataset.theme="light";}})();</script>';

function layout({ title, description, active = '', body = '', bodyClass = '', showProgress = false, preScript = '' }) {
  return `<!DOCTYPE html>
<html lang="zh-CN" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="color-scheme" content="light dark">
<link rel="icon" href="assets/favicon.svg" type="image/svg+xml">
${themeBoot}
<link rel="stylesheet" href="assets/style.css">
</head>
<body${bodyClass ? ` class="${bodyClass}"` : ''}>
<a class="skip-link" href="#main">跳到主要内容</a>
<header class="site-header">
  <div class="wrap header-inner">
    <a class="brand" href="index.html" aria-label="中华历史八册 · 首页">
      <span class="brand-seal" aria-hidden="true">史</span>
      <span class="brand-text"><strong>中华历史八册</strong><small>写给中小学生的中国历史</small></span>
    </a>
    <nav class="main-nav" aria-label="主导航">
      ${NAV.map((n) => `<a href="${n.href}"${n.key === active ? ' aria-current="page"' : ''}>${n.label}</a>`).join('\n      ')}
    </nav>
    <button class="theme-toggle" id="theme-toggle" type="button" aria-label="切换深色 / 浅色主题" title="切换深色 / 浅色主题">
      ${themeIcons.moon}
      ${themeIcons.sun}
    </button>
  </div>
</header>
${showProgress ? '<div class="progress-bar" id="progress-bar" aria-hidden="true"><span id="progress-bar-fill"></span></div>' : ''}
${body}
<footer class="site-footer">
  <div class="wrap footer-grid">
    <div class="footer-brand">
      <a class="brand" href="index.html" aria-label="中华历史八册 · 首页">
        <span class="brand-seal" aria-hidden="true">史</span>
        <span class="brand-text"><strong>中华历史八册</strong><small>写给中小学生的中国历史</small></span>
      </a>
      <p>八册书，一条长河。把朝代、人物、大事和“为什么”读明白。</p>
    </div>
    <nav class="footer-nav" aria-label="页脚导航">
      <a href="index.html">首页</a>
      <a href="index.html#books">八册目录</a>
      <a href="dynasties.html">朝代速查</a>
      <a href="timeline.html">历史长河</a>
      <a href="quiz.html">闯关小测</a>
    </nav>
  </div>
  <div class="wrap footer-bottom">
    <p>年代采用学界与教材常用说法，远古年代为约数。本书是供中小学生学习参考的课外读物，不是官方统编教材。</p>
    <p><a href="#main">回到顶部 ↑</a></p>
  </div>
</footer>
<script src="assets/app.js" defer></script>
${preScript}
</body>
</html>
`;
}

/* ---------- 首页 ---------- */
function indexPage() {
  const river = vols.map((v, i) => `<li style="--river-color:${palette[i]}">
        <span class="river-no">${String(v.num).padStart(2, '0')}</span>
        <span class="river-name">${esc(v.title)}</span>
        <span class="river-period">${esc(v.period)}</span>
      </li>`).join('\n      ');

  const tips = studyTips.map((t) => `<article class="tip">
        <span class="tip-mark" aria-hidden="true">${esc(t.mark)}</span>
        <div><h3>${esc(t.title)}</h3><p>${esc(t.text)}</p></div>
      </article>`).join('\n      ');

  const books = vols.map((v, i) => `<a class="book-card" href="${v.slug}" style="--book-c:${palette[i]}">
        <div class="book-top"><span class="book-num">第${cnNums[i]}册</span><span class="book-period">${esc(v.period)}</span></div>
        <h3>${esc(v.title)}</h3>
        <p class="book-blurb">${esc(v.blurb)}</p>
        <p class="book-meta">${v.chapters.length} 课 · ${uniqPeople(v)} 位人物 · ${eventCount(v)} 件大事 · ${quizBank.volumes[v.num].questions.length} 道题</p>
        <span class="book-cta">翻开这一册 ${arrow}</span>
      </a>`).join('\n    ');

  const reasons = changeReasons.map((r) => `<article class="reason">
        <span class="reason-icon" aria-hidden="true">${esc(r.icon)}</span>
        <h3>${esc(r.title)}</h3>
        <p>${esc(r.text)}</p>
        <p class="reason-example">${esc(r.example)}</p>
      </article>`).join('\n      ');

  const body = `<main id="main">
  <section class="hero">
    <div class="wrap hero-grid">
      <div class="hero-copy">
        <p class="eyebrow">给孩子的中国历史通识课 · 全八册</p>
        <h1>把五千年，<br><em>读成一条长河。</em></h1>
        <p class="lead">从元谋人的第一块石器，到今天的中国——八册书、${totalLessons} 课，沿着时间的长河，把朝代、人物、大事和“为什么”一次读明白。</p>
        <div class="hero-actions">
          <a class="btn btn-primary" href="vol-1.html">从第一册开始读 ${arrow}</a>
          <a class="btn btn-ghost" href="#books">看看八册目录</a>
        </div>
        <dl class="hero-stats">
          <div><dt>册</dt><dd>8</dd></div>
          <div><dt>课</dt><dd>${totalLessons}</dd></div>
          <div><dt>位历史人物</dt><dd>${totalPeople}</dd></div>
          <div><dt>件大事记</dt><dd>${totalEvents}</dd></div>
        </dl>
      </div>
      <div class="hero-art" aria-hidden="true">
        <div class="scroll-card">
          <div class="scroll-head"><span>历史长河</span><span>约前 170 万年 — 今天</span></div>
          <ol class="river">
      ${river}
          </ol>
        </div>
      </div>
    </div>
  </section>

  <section class="section tips-section" aria-labelledby="how-title">
    <div class="wrap">
      <div class="section-head">
        <p class="eyebrow">怎么读这套书</p>
        <h2 id="how-title">三步，把历史读进去</h2>
      </div>
      <div class="tip-grid">
      ${tips}
      </div>
    </div>
  </section>

  <section class="section books-section" id="books" aria-labelledby="books-title">
    <div class="wrap">
      <div class="section-head">
        <p class="eyebrow">八册目录</p>
        <h2 id="books-title">八册书，一条长河</h2>
        <p>按时间顺序排列。每一册都有一个主题，每一课都有“人物卡片”“大事记”和“为什么”。</p>
      </div>
      <div class="book-grid">
    ${books}
      </div>
    </div>
  </section>

  <section class="section why-section" id="why" aria-labelledby="why-title">
    <div class="wrap">
      <div class="section-head">
        <p class="eyebrow">读历史，要问为什么</p>
        <h2 id="why-title">王朝为什么会更替？</h2>
        <p>一个王朝的结束，往往不是一件事造成的。下面五条线索，帮你读懂每一课的“为什么更替”。</p>
      </div>
      <div class="reasons-grid">
      ${reasons}
      </div>
      <p class="why-note"><strong>注意：</strong>改朝换代的原因从来不是单一的。读每一课时，试着找出“哪几条原因同时起了作用”，再和同学说一说你的看法。<br><a class="why-more" href="dynasties.html">逐朝查看关键事件和主要原因 ${arrow}</a></p>
    </div>
  </section>

  <section class="section cta-section" aria-label="闯关小测">
    <div class="wrap">
      <div class="quiz-cta">
        <div>
          <p class="eyebrow">读完之后</p>
          <h2>来闯关小测，看看你记住了多少</h2>
          <p>每课有专属题库：学完一课随机抽 5 道；也可以整册或跨册综合闯关。全书 ${totalLessons} 个板块，共 ${quizBank.total} 道题，即时反馈并附解析。</p>
        </div>
        <a class="btn btn-primary" href="quiz.html">开始闯关 ${arrow}</a>
      </div>
    </div>
  </section>
</main>`;
  return layout({
    title: '中华历史八册 · 写给中小学生的中国历史',
    description: '面向中小学生的中国历史课外读物：八册 41 课，从远古到中华人民共和国，包含朝代年代、历史人物、大事记和改朝换代的原因分析。',
    active: 'home',
    bodyClass: 'home',
    body
  });
}

/* ---------- 分册页 ---------- */
function quickHTML(c) {
  const q = c.quick;
  const labels = quickLabels(c);
  return `<div class="quick-card">
          <p class="quick-title">速览</p>
          <dl>
            <div><dt>${labels.founder}</dt><dd>${esc(q.founder)}</dd></div>
            <div><dt>${labels.capital}</dt><dd>${esc(q.capital)}</dd></div>
            <div><dt>${labels.endCause}</dt><dd>${esc(q.endCause)}</dd></div>
          </dl>
        </div>`;
}

function transitionHTML(t) {
  return `<div class="change-block">
        <p class="change-kicker">为什么更替 · 原因分析</p>
        <h3>${esc(t.title)}</h3>
        <p class="change-headline">${esc(t.headline)}</p>
        <ol class="chain">
          ${t.chain.map((s) => `<li><span aria-hidden="true"></span><p>${esc(s)}</p></li>`).join('\n          ')}
        </ol>
        <p class="change-text">${esc(t.text)}</p>
      </div>`;
}

const quizJson = (data) => JSON.stringify(data).replace(/</g, '\\u003c');

function volumeQuizData(v) {
  return quizJson({
    chapters: Object.fromEntries(v.chapters.map((c) => [c.id, quizBank.chapters[c.id]])),
    volumes: { [v.num]: quizBank.volumes[v.num] }
  });
}

function inlineQuizHTML(c) {
  const entry = quizBank.chapters[c.id];
  const count = entry.questions.length;
  const round = Math.min(5, count);
  return `<section class="quiz-app lesson-quiz" data-quiz data-quiz-chapter="${esc(c.id)}" data-quiz-round="${round}" aria-labelledby="quiz-title-${esc(c.id)}">
          <div class="lesson-quiz-head">
            <p class="eyebrow">学完这一课 · 课后小测</p>
            <h3 id="quiz-title-${esc(c.id)}">测一测：${esc(c.name)}</h3>
            <p class="lesson-quiz-intro">本课专属题库共 <strong>${count}</strong> 道题，全部根据上面这一课的内容生成。每次随机抽 <strong>${round}</strong> 道，答完马上看解析。</p>
          </div>
          <div class="quiz-top"><span class="quiz-progress">第 1 / ${round} 题</span><span class="quiz-score">已答对 0 题</span></div>
          <div class="quiz-bar" aria-hidden="true"><span class="quiz-bar-fill"></span></div>
          <div class="quiz-body">
            <noscript><p>小测需要启用 JavaScript 才能作答。先读一读上面的课文吧。</p></noscript>
          </div>
          <div class="quiz-footer">
            <span>只测这一课 · 随机抽题</span>
            <span class="quiz-footer-actions">
              <button class="btn btn-ghost btn-small quiz-restart" type="button">换一组题</button>
              <a class="btn btn-ghost btn-small" href="quiz.html?scope=chapter:${esc(c.id)}#quiz-app">本课专项闯关</a>
            </span>
          </div>
        </section>`;
}

function chapterHTML(c, i) {
  const people = c.people.map((p) => `<article class="person">
            <span class="person-avatar" aria-hidden="true">${esc([...p.name][0])}</span>
            <div class="person-name"><h4>${esc(p.name)}</h4><p class="person-role">${esc(p.role)}</p></div>
            <p class="person-text">${esc(p.text)}</p>
          </article>`).join('\n          ');
  const events = c.events.map((e) => `<li${e.key ? ' class="is-key"' : ''}>
            <p class="event-date">${esc(e.date)}${e.key ? ' · 关键事件' : ''}</p>
            <h4>${esc(e.title)}</h4>
            <p class="event-text">${esc(e.text)}</p>
          </li>`).join('\n          ');
  return `<article class="chapter" id="${c.id}">
        <header class="chapter-head">
          <span class="chapter-no">第 ${i + 1} 课</span>
          <h2>${esc(c.name)}</h2>
          <p class="chapter-sub">${esc(c.subtitle)}</p>
          <p class="chapter-dates">${clock}<span>${esc(c.dates)}</span></p>
        </header>
        <p class="lede">${esc(c.lede)}</p>
        <dl class="facts">
          ${c.facts.map(([k, val]) => `<div><dt>${esc(k)}</dt><dd>${esc(val)}</dd></div>`).join('\n          ')}
        </dl>
        <div class="story">
          ${c.story.map((p) => `<p>${esc(p)}</p>`).join('\n          ')}
        </div>
        <h3 class="block-title">人物卡片</h3>
        <div class="people-grid">
          ${people}
        </div>
        <h3 class="block-title">大事记</h3>
        <ol class="events">
          ${events}
        </ol>
        ${c.quick ? quickHTML(c) : ''}
        ${c.transition ? transitionHTML(c.transition) : ''}
        <details class="think">
          <summary><span class="think-tag">想一想</span><span>${esc(c.think.q)}</span></summary>
          <div class="think-answer"><p>${esc(c.think.a)}</p></div>
        </details>
        ${c.bridge ? `<p class="bridge"><span>下一站</span>${esc(c.bridge)}</p>` : ''}
        ${inlineQuizHTML(c)}
      </article>`;
}

function volPage(v, idx) {
  const prev = vols[idx - 1];
  const next = vols[idx + 1];
  const volQuizCount = quizBank.volumes[v.num].questions.length;
  const toc = v.chapters.map((c, i) => `<li><a href="#${c.id}"><span class="toc-no">${String(i + 1).padStart(2, '0')}</span><span>${esc(c.name)}</span></a></li>`).join('\n          ');
  const chapters = v.chapters.map((c, i) => chapterHTML(c, i)).join('\n\n      ');
  const pager = `<nav class="vol-pager wrap" aria-label="翻册">
      ${prev ? `<a class="pager-link prev" href="${prev.slug}"><span>← 上一册</span><strong>${esc(prev.title)}</strong></a>` : '<span></span>'}
      ${next ? `<a class="pager-link next" href="${next.slug}"><span>下一册 →</span><strong>${esc(next.title)}</strong></a>` : '<span></span>'}
    </nav>`;

  const body = `<main id="main" class="vol-main">
  <header class="vol-hero">
    <div class="wrap">
      <a class="back-link" href="index.html#books">← 返回八册目录</a>
      <p class="eyebrow">第${cnNums[idx]}册 / 共八册</p>
      <h1>${esc(v.title)}</h1>
      <p class="vol-period">${esc(v.period)}</p>
      <p class="vol-intro">${esc(v.intro)}</p>
      <div class="goal-box">
        <p class="goal-title">学完这一册，你会——</p>
        <ul class="goal-list">
          ${v.goals.map((g) => `<li>${esc(g)}</li>`).join('\n          ')}
        </ul>
      </div>
      <div class="vol-actions">
        <a class="btn btn-primary" href="#${v.chapters[0].id}">开始阅读这一册 ${arrow}</a>
        <a class="btn btn-ghost" href="quiz.html?scope=volume:${v.num}#quiz-app">本册综合小测（${volQuizCount} 题）</a>
      </div>
    </div>
  </header>
  <div class="wrap vol-layout">
    <aside class="toc" aria-label="本册目录">
      <p class="toc-title">本册目录</p>
      <ol>
          ${toc}
      </ol>
      <a class="toc-quiz" href="quiz.html?scope=volume:${v.num}#quiz-app">本册综合小测 →</a>
    </aside>
    <div class="chapters">
      ${chapters}
      <script type="application/json" id="quiz-bank-data">${volumeQuizData(v)}</script>
    </div>
  </div>
  ${pager}
</main>`;

  return layout({
    title: `第${cnNums[idx]}册 · ${v.title}（${v.period}）｜中华历史八册`,
    description: `${v.title}：${v.blurb} 适合中小学生的历史读物，包含人物卡片、大事记和原因分析。`,
    active: 'books',
    bodyClass: 'page-vol',
    showProgress: true,
    body
  });
}

/* ---------- 朝代速查页 ---------- */
function dynastiesPage() {
  const rows = dynastyTable.map((d) => {
    const hay = [d.name, d.dates, d.founder, d.capital, d.end, d.why, `第${cnNums[d.vol - 1]}册`, vols[d.vol - 1].title].join(' ').toLowerCase();
    return `<tr data-search="${esc(hay)}">
            <th scope="row"><a href="vol-${d.vol}.html#${d.anchor}">${esc(d.name)}</a><span class="table-vol">第${cnNums[d.vol - 1]}册 · ${esc(vols[d.vol - 1].title)}</span></th>
            <td class="td-dates">${esc(d.dates)}</td>
            <td>${esc(d.founder)}</td>
            <td>${esc(d.capital)}</td>
            <td class="td-end"><span class="td-end-event">${esc(d.end)}</span><span class="td-end-why"><strong>${esc(d.whyLabel || '主要原因')}</strong>${esc(d.why)}</span></td>
          </tr>`;
  }).join('\n          ');

  const body = `<main id="main">
  <section class="page-hero">
    <div class="wrap">
      <p class="eyebrow">随手查一查</p>
      <h1>朝代与时期速查</h1>
      <p class="lead">从夏朝到中华人民共和国，按时间先后排好。每个时期都有年代、建立者、都城，还有它结束的关键事件和主要原因。点时期名称，就能跳到教材里对应的那一课。</p>
    </div>
  </section>
  <section class="lookup-section">
    <div class="wrap">
      <div class="search-bar">
        ${searchIcon}
        <label class="sr-only" for="dynasty-search">搜索朝代或时期</label>
        <input id="dynasty-search" type="search" placeholder="搜索朝代、年代、人物、都城、事件或原因…" autocomplete="off" spellcheck="false">
      </div>
      <p class="search-count" id="dynasty-count" role="status" aria-live="polite">显示全部 ${dynastyTable.length} 个时期</p>
      <div class="table-wrap">
        <table class="dynasty-table" id="dynasty-table">
          <caption class="sr-only">中国历代主要朝代与时期速查表</caption>
          <thead>
            <tr><th scope="col">时期</th><th scope="col">年代</th><th scope="col">建立者</th><th scope="col">都城</th><th scope="col">关键事件与主要原因</th></tr>
          </thead>
          <tbody>
          ${rows}
          </tbody>
        </table>
      </div>
      <p class="empty-state" id="dynasty-empty" hidden>没有找到相关时期。换一个关键词试试，比如“唐”“长安”“起义”。</p>
      <div class="table-notes">
        <p><strong>怎么读最后一列</strong>：上面写的是结束的“关键事件”，下面写的是“主要原因”。事件往往是导火索，背后常常还有多条原因；可以回到首页的“五条线索”对照着看。</p>
        <p><strong>读表提示</strong>：同一时期可能有多个政权并立，例如辽、北宋、西夏、金。表中按主要线索排列，读的时候可以对照“历史长河”。</p>
        <p><strong>年代说明</strong>：清朝 1636 年改国号为清，1644 年入关，1912 年清帝退位；元朝 1206 年建立蒙古汗国，1271 年忽必烈改国号为元。远古和夏商周的年代为约数。中华人民共和国仍在不断发展，表中最后一列写的是它持续发展的原因。</p>
      </div>
      <p class="lookup-next">想读故事、看人物和“为什么更替”？<a href="index.html#books">回到八册目录</a>。</p>
    </div>
  </section>
</main>`;
  return layout({
    title: '朝代与时期速查｜中华历史八册',
    description: '中国历代主要朝代与时期速查表：夏、商、西周、春秋战国、秦、汉、三国、两晋南北朝、隋、唐、五代十国、宋辽夏金、元、明、清、中华民国、中华人民共和国，含年代、建立者、都城和结束原因。',
    active: 'dynasties',
    bodyClass: 'page-lookup',
    body
  });
}

/* ---------- 历史长河页 ---------- */
function timelinePage() {
  const songLines = dynastySong.split('。').filter(Boolean).map((s) => s + '。');
  const eras = vols.map((v, i) => `<section class="era" aria-labelledby="era-${v.num}">
        <header class="era-head">
          <span class="era-num" aria-hidden="true">${cnNums[i]}</span>
          <div><h2 id="era-${v.num}"><a href="${v.slug}">${esc(v.title)}</a></h2><p class="era-period">${esc(v.period)} · 第${cnNums[i]}册</p></div>
        </header>
        <ol class="era-list">
          ${v.chapters.map((c) => `<li class="era-item">
            <span class="era-dot" aria-hidden="true"></span>
            <a class="era-card" href="${v.slug}#${c.id}">
              <span class="era-date">${esc(c.dates)}</span>
              <h3>${esc(c.name)}</h3>
              <p>${esc(c.lede)}</p>
            </a>
          </li>`).join('\n          ')}
        </ol>
      </section>`).join('\n      ');

  const reasons = changeReasons.map((r) => `<li><span class="why-chip" aria-hidden="true">${esc(r.icon)}</span><strong>${esc(r.title)}</strong><span>${esc(r.text.split('。')[0])}。</span><span class="why-example">例如：${esc(r.example)}</span></li>`).join('\n        ');

  const body = `<main id="main">
  <section class="page-hero">
    <div class="wrap">
      <p class="eyebrow">一眼看五千年</p>
      <h1>历史长河</h1>
      <p class="lead">一条时间线，从远古一直走到今天。先背一背朝代歌，再沿着八册书往下看；点任意一课，就能翻开对应的故事。</p>
    </div>
  </section>
  <section class="timeline-section">
    <div class="wrap timeline-wrap">
      <div class="song-card">
        <p class="song-label">朝代歌</p>
        <div>
          <p class="song-intro">记住这首小歌，五千年的大顺序就有了。</p>
          <p class="song-text">${songLines.map((l) => `<span>${esc(l)}</span>`).join('\n            ')}</p>
        </div>
      </div>
      <h2 class="sr-only">按八册排列的历史长河</h2>
      <div class="timeline">
      ${eras}
      </div>
      <div class="why-box">
        <h2>它们为什么会结束？</h2>
        <ul class="why-list">
        ${reasons}
        </ul>
        <p class="why-note"><strong>想一想：</strong>每一个王朝的结束，都不止一条原因。你能从上面五条里，找到秦朝、隋朝和明朝的共同点吗？</p>
        <p class="why-note"><strong>逐朝对照：</strong>看看每个时期结束的关键事件和主要原因，再和首页的五条线索对照。<br><a class="why-more" href="dynasties.html">打开朝代速查表 ${arrow}</a></p>
      </div>
      <div class="timeline-end">
        <p>看完整条长河，来试试你记住了多少。</p>
        <a class="btn btn-primary" href="quiz.html">去闯关小测 ${arrow}</a>
      </div>
    </div>
  </section>
</main>`;
  return layout({
    title: '历史长河 · 朝代歌与时间线｜中华历史八册',
    description: '中国历史时间线：从远古到中华人民共和国，按八册顺序串起重要时期，附朝代歌与改朝换代常见原因。',
    active: 'timeline',
    bodyClass: 'page-timeline',
    body
  });
}

/* ---------- 闯关小测页 ---------- */
function quizPage() {
  const optionGroups = vols.map((v) => {
    const volBank = quizBank.volumes[v.num];
    const chapterOptions = v.chapters.map((c, i) => `<option value="chapter:${esc(c.id)}">第 ${i + 1} 课　${esc(c.name)}（${quizBank.chapters[c.id].questions.length} 题）</option>`).join('\n              ');
    return `<optgroup label="第${cnNums[v.num - 1]}册 · ${esc(v.title)}">
              <option value="volume:${v.num}">全册综合 · ${esc(v.title)}（${volBank.questions.length} 题）</option>
              ${chapterOptions}
            </optgroup>`;
  }).join('\n            ');
  const data = quizJson(quizBank);
  const body = `<main id="main">
  <section class="page-hero">
    <div class="wrap">
      <p class="eyebrow">学完一个板块 · 立刻测一测</p>
      <h1>每个板块，都有一套专属小测</h1>
      <p class="lead">全书 ${totalLessons} 个学习板块，共 ${quizBank.total} 道题，全部来自对应板块的课文内容。先选一册或一课：一课专项随机抽 5 道，全册综合随机抽 10 道。每道题只有一次选择机会，答完马上看解析。</p>
    </div>
  </section>
  <section class="quiz-section">
    <div class="wrap quiz-wrap">
      <script type="application/json" id="quiz-bank-data">${data}</script>
      <div class="quiz-picker">
        <label for="quiz-scope">选择学习板块</label>
        <select id="quiz-scope" aria-describedby="quiz-scope-hint">
          ${optionGroups}
        </select>
        <p id="quiz-scope-hint">选哪一课，就只从那一课的题库抽题；选“全册综合”，就从这一册各课的题库中抽题。</p>
      </div>
      <div class="quiz-app" id="quiz-app" data-quiz data-quiz-standalone>
        <div class="quiz-top"><span class="quiz-progress">准备抽题…</span><span class="quiz-score">已答对 0 题</span></div>
        <div class="quiz-bar" aria-hidden="true"><span class="quiz-bar-fill"></span></div>
        <div class="quiz-body">
          <noscript><p>小测需要启用 JavaScript 才能作答。也可以直接回到教材阅读。</p></noscript>
        </div>
        <div class="quiz-footer">
          <span class="quiz-context-note">只测所选板块 · 随机抽题</span>
          <button class="btn btn-ghost btn-small quiz-restart" type="button">换一组题</button>
        </div>
      </div>
      <p class="quiz-back">想先回去温习？<a href="index.html#books">打开八册目录</a> · <a href="dynasties.html">朝代速查</a></p>
    </div>
  </section>
</main>`;
  return layout({
    title: '分板块闯关小测｜中华历史八册',
    description: `每个学习板块都有专属小测题库：全书 ${totalLessons} 个板块共 ${quizBank.total} 道题，按课或按册随机抽题，即时反馈加解析，覆盖中国历史八册重点知识。`,
    active: 'quiz',
    bodyClass: 'page-quiz',
    body
  });
}

/* ---------- 写出文件 ---------- */
const files = new Map();
files.set('index.html', indexPage());
vols.forEach((v, i) => files.set(v.slug, volPage(v, i)));
files.set('dynasties.html', dynastiesPage());
files.set('timeline.html', timelinePage());
files.set('quiz.html', quizPage());

await mkdir(ROOT, { recursive: true });
for (const [name, html] of files) {
  await writeFile(path.join(ROOT, name), html, 'utf8');
  console.log(`  写入 ${name}  (${(Buffer.byteLength(html) / 1024).toFixed(1)} KB)`);
}
console.log(`✓ 生成完成：${files.size} 个页面 → ${ROOT}`);
