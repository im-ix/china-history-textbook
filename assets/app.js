/* 中华历史八册 — 交互脚本（无依赖，离线可用）
   1. 深浅色主题切换（记忆在本机 localStorage）
   2. 分册页阅读进度条 + 目录当前位置高亮
   3. 朝代速查即时过滤
   4. 分板块闯关小测：按板块抽题、随机抽题、即时反馈、成绩页
*/
(function () {
  'use strict';
  var doc = document;
  var root = doc.documentElement;
  var THEME_KEY = 'zgjs-theme';
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var motion = reduceMotion ? 'auto' : 'smooth';

  /* ---------- 1. 主题 ---------- */
  var themeBtn = doc.getElementById('theme-toggle');
  if (themeBtn) {
    var syncTheme = function () {
      var dark = root.dataset.theme === 'dark';
      var label = dark ? '切换到浅色主题' : '切换到深色主题';
      themeBtn.setAttribute('aria-label', label);
      themeBtn.setAttribute('title', label);
      themeBtn.setAttribute('aria-pressed', String(dark));
    };
    syncTheme();
    themeBtn.addEventListener('click', function () {
      var next = root.dataset.theme === 'dark' ? 'light' : 'dark';
      root.dataset.theme = next;
      try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* 仅在本次阅读中生效 */ }
      syncTheme();
    });
  }

  /* ---------- 2. 进度条 + 目录高亮 ---------- */
  (function () {
    var fill = doc.getElementById('progress-bar-fill');
    var tocLinks = [];
    Array.prototype.forEach.call(doc.querySelectorAll('.toc a[href^="#"]'), function (a) {
      var target = doc.getElementById(a.getAttribute('href').slice(1));
      if (target) tocLinks.push({ link: a, section: target });
    });
    if (!fill && !tocLinks.length) return;

    var ticking = false;
    var update = function () {
      ticking = false;
      if (fill) {
        var max = doc.documentElement.scrollHeight - window.innerHeight;
        var ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 1;
        fill.style.width = (ratio * 100).toFixed(2) + '%';
      }
      if (tocLinks.length) {
        var current = tocLinks[0];
        for (var i = 0; i < tocLinks.length; i++) {
          if (tocLinks[i].section.getBoundingClientRect().top <= 160) current = tocLinks[i];
        }
        if (window.innerHeight + window.scrollY >= doc.documentElement.scrollHeight - 2) {
          current = tocLinks[tocLinks.length - 1];
        }
        for (var j = 0; j < tocLinks.length; j++) {
          var active = tocLinks[j] === current;
          tocLinks[j].link.classList.toggle('is-current', active);
          if (active) tocLinks[j].link.setAttribute('aria-current', 'location');
          else tocLinks[j].link.removeAttribute('aria-current');
        }
      }
    };
    var onScroll = function () {
      if (!ticking) { ticking = true; window.requestAnimationFrame(update); }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    update();
  })();

  /* ---------- 3. 朝代速查：即时过滤 ---------- */
  (function () {
    var search = doc.getElementById('dynasty-search');
    if (!search) return;
    var rows = Array.prototype.slice.call(doc.querySelectorAll('#dynasty-table tbody tr'));
    var countEl = doc.getElementById('dynasty-count');
    var emptyEl = doc.getElementById('dynasty-empty');
    var total = rows.length;
    var haystack = rows.map(function (tr) { return (tr.dataset.search || '').toLowerCase().replace(/\s+/g, ''); });

    var apply = function () {
      var q = search.value.trim().toLowerCase().replace(/\s+/g, '');
      var alt = q.charAt(q.length - 1) === '朝' ? q.slice(0, -1) : '';
      var shown = 0;
      rows.forEach(function (tr, i) {
        var ok = !q || haystack[i].indexOf(q) !== -1 || (alt !== '' && haystack[i].indexOf(alt) !== -1);
        tr.hidden = !ok;
        if (ok) shown++;
      });
      countEl.textContent = shown === total ? '显示全部 ' + total + ' 个时期' : '显示 ' + shown + ' / ' + total + ' 个时期';
      emptyEl.hidden = shown !== 0;
    };
    search.addEventListener('input', apply);
    search.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && search.value) { search.value = ''; apply(); }
    });
    apply();
  })();

  /* ---------- 4. 分板块闯关小测 ---------- */
  (function () {
    var bankEl = doc.getElementById('quiz-bank-data');
    if (!bankEl) return;
    var bank;
    try { bank = JSON.parse(bankEl.textContent); } catch (e) { return; }
    if (!bank || !bank.chapters || !bank.volumes) return;
    var apps = doc.querySelectorAll('[data-quiz]');
    if (!apps.length) return;
    var scopeSelect = doc.getElementById('quiz-scope');

    function el(tag, className, text) {
      var node = doc.createElement(tag);
      if (className) node.className = className;
      if (text != null) node.textContent = text;
      return node;
    }
    function shuffle(arr) {
      var a = arr.slice();
      for (var i = a.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var tmp = a[i]; a[i] = a[j]; a[j] = tmp;
      }
      return a;
    }

    function resolveScope(scope) {
      var parts = String(scope || '').split(':');
      var kind = parts[0];
      var id = parts[1];
      if (kind === 'chapter' && bank.chapters[id]) {
        var c = bank.chapters[id];
        if (!c.questions || !c.questions.length) return null;
        return {
          value: 'chapter:' + id,
          kind: 'chapter',
          id: id,
          vol: c.vol,
          context: c.label,
          questions: c.questions,
          size: 5,
          backHref: 'vol-' + c.vol + '.html#' + id,
          backText: '回到本课课文'
        };
      }
      if (kind === 'volume' && bank.volumes[id]) {
        var v = bank.volumes[id];
        if (!v.questions || !v.questions.length) return null;
        return {
          value: 'volume:' + id,
          kind: 'volume',
          id: id,
          vol: v.vol,
          context: v.label,
          questions: v.questions,
          size: 10,
          backHref: 'vol-' + v.vol + '.html',
          backText: '回到本册温习'
        };
      }
      return null;
    }

    function mountQuiz(app) {
      var isStandalone = app.hasAttribute('data-quiz-standalone');
      var progressEl = app.querySelector('.quiz-progress');
      var scoreEl = app.querySelector('.quiz-score');
      var barEl = app.querySelector('.quiz-bar-fill');
      var bodyEl = app.querySelector('.quiz-body');
      var restartBtn = app.querySelector('.quiz-restart');
      if (!progressEl || !scoreEl || !barEl || !bodyEl || !restartBtn) return;

      var fixedScope = isStandalone ? null : 'chapter:' + app.getAttribute('data-quiz-chapter');
      var roundCap = parseInt(app.getAttribute('data-quiz-round'), 10) || 0;
      var activeScope = fixedScope;
      if (isStandalone && scopeSelect) {
        var requested = '';
        try {
          requested = new URLSearchParams(window.location.search).get('scope') || '';
        } catch (e) { requested = ''; }
        if (requested && resolveScope(requested)) scopeSelect.value = requested;
        if (!scopeSelect.value) scopeSelect.selectedIndex = 0;
        activeScope = scopeSelect.value;
      }
      if (!resolveScope(activeScope)) return;

      var info;
      var ROUND = 0;
      var round = [];
      var index = 0;
      var correct = 0;
      var locked = false;

      function setTop() {
        progressEl.textContent = '第 ' + Math.min(index + 1, ROUND) + ' / ' + ROUND + ' 题';
        scoreEl.textContent = '已答对 ' + correct + ' 题';
      }
      function scrollToQuiz() {
        app.scrollIntoView({ behavior: motion, block: 'start' });
      }

      function newRound(scroll) {
        var current = resolveScope(activeScope);
        if (!current) return;
        info = current;
        ROUND = roundCap
          ? Math.min(roundCap, info.questions.length)
          : Math.min(info.size, info.questions.length);
        round = shuffle(info.questions).slice(0, ROUND).map(function (item) {
          var options = shuffle(item.options.map(function (text, i) {
            return { text: text, ok: i === item.a };
          }));
          return { q: item.q, why: item.why, options: options };
        });
        index = 0;
        correct = 0;
        locked = false;
        renderQuestion(false);
        if (scroll) {
          var heading = bodyEl.querySelector('.quiz-q');
          if (heading) heading.focus({ preventScroll: true });
          scrollToQuiz();
        }
      }

      function renderQuestion(moveFocus) {
        locked = false;
        bodyEl.textContent = '';
        var item = round[index];
        if (!item) return;
        var card = el('div', 'quiz-card');

        card.appendChild(el('p', 'eyebrow', info.context + ' · 单选题'));
        var heading = el('h2', 'quiz-q', item.q);
        heading.tabIndex = -1;
        card.appendChild(heading);

        var opts = el('div', 'quiz-options');
        opts.setAttribute('role', 'group');
        opts.setAttribute('aria-label', '请选择一个答案');

        var feedback = el('div', 'quiz-feedback');
        feedback.hidden = true;
        feedback.setAttribute('role', 'status');
        feedback.setAttribute('aria-live', 'polite');

        var nextWrap = el('div', 'quiz-next');
        var nextBtn = el('button', 'btn btn-primary', index === ROUND - 1 ? '查看成绩 →' : '下一题 →');
        nextBtn.type = 'button';
        nextBtn.hidden = true;
        nextWrap.appendChild(nextBtn);

        item.options.forEach(function (opt, i) {
          var btn = el('button', 'quiz-option');
          btn.type = 'button';
          btn.appendChild(el('span', 'quiz-option-key', 'ABCD'.charAt(i)));
          btn.appendChild(el('span', 'quiz-option-text', opt.text));
          btn.addEventListener('click', function () {
            choose(i, card, item, feedback, nextBtn);
          });
          opts.appendChild(btn);
        });

        nextBtn.addEventListener('click', function () {
          if (index === ROUND - 1) { renderResult(); }
          else { index += 1; renderQuestion(true); }
        });

        card.appendChild(opts);
        card.appendChild(feedback);
        card.appendChild(nextWrap);
        bodyEl.appendChild(card);

        setTop();
        barEl.style.width = ((index / ROUND) * 100).toFixed(2) + '%';

        if (moveFocus) {
          heading.focus({ preventScroll: true });
          scrollToQuiz();
        }
      }

      function choose(picked, card, item, feedback, nextBtn) {
        if (locked) return;
        locked = true;

        var buttons = card.querySelectorAll('.quiz-option');
        var isRight = !!item.options[picked].ok;
        Array.prototype.forEach.call(buttons, function (b, j) {
          b.disabled = true;
          if (item.options[j].ok) b.classList.add('is-correct');
          else if (j === picked) b.classList.add('is-wrong');
          else b.classList.add('is-dim');
        });

        if (isRight) correct += 1;

        feedback.textContent = '';
        feedback.className = 'quiz-feedback ' + (isRight ? 'is-good' : 'is-bad');
        feedback.appendChild(el('strong', null, isRight ? '答对了！' : '答错了，再想想～'));
        var p = el('p');
        if (!isRight) {
          var answerIndex = 0;
          item.options.forEach(function (o, k) { if (o.ok) answerIndex = k; });
          p.appendChild(el('b', null, '正确答案是 ' + 'ABCD'.charAt(answerIndex) + '。'));
        }
        p.appendChild(doc.createTextNode(item.why));
        feedback.appendChild(p);
        feedback.hidden = false;

        scoreEl.textContent = '已答对 ' + correct + ' 题';
        barEl.style.width = (((index + 1) / ROUND) * 100).toFixed(2) + '%';
        nextBtn.textContent = index === ROUND - 1 ? '查看成绩 →' : '下一题 →';
        nextBtn.hidden = false;
      }

      function renderResult() {
        bodyEl.textContent = '';
        progressEl.textContent = '已完成 ' + ROUND + ' / ' + ROUND + ' 题';
        scoreEl.textContent = '答对 ' + correct + ' / ' + ROUND + ' 题';
        barEl.style.width = '100%';

        var box = el('div', 'quiz-result');
        box.appendChild(el('p', 'eyebrow', info.kind === 'volume' ? '本轮成绩 · 全册综合' : '本轮成绩 · 本课专项'));
        var num = el('p', 'quiz-result-num');
        num.appendChild(el('strong', null, String(correct)));
        num.appendChild(el('span', null, '/ ' + ROUND));
        box.appendChild(num);

        var title, text;
        var rate = correct / ROUND;
        var scopeName = info.kind === 'volume' ? '本册' : '这一课';
        if (rate >= 0.9) {
          title = '历史小学霸，了不起！';
          text = '你答对了 ' + correct + ' 道题。试着用自己的话，把' + scopeName + '的重点讲给同学听。';
        } else if (rate >= 0.7) {
          title = '很不错，再来一次会更好！';
          text = '大部分知识你已经记住了。答错的地方回到书里再读一遍，会记得更牢。';
        } else if (rate >= 0.5) {
          title = '已经记住不少啦，继续加油！';
          text = '回到教材，把错题涉及的课文再读一遍，然后换一组题再来一次。';
        } else {
          title = '别灰心，回书里找找答案吧。';
          text = '历史不是死记硬背。先把' + scopeName + '的课文读一遍，再来闯关，你一定会进步。';
        }
        box.appendChild(el('h2', null, title));
        box.appendChild(el('p', 'quiz-result-text', text));

        var actions = el('div', 'quiz-result-actions');
        var again = el('button', 'btn btn-primary', '再来一组');
        again.type = 'button';
        again.addEventListener('click', function () { newRound(true); });
        var back = el('a', 'btn btn-ghost', info.backText);
        back.href = info.backHref;
        actions.appendChild(again);
        actions.appendChild(back);
        box.appendChild(actions);
        bodyEl.appendChild(box);
        again.focus({ preventScroll: true });
        scrollToQuiz();
      }

      restartBtn.addEventListener('click', function () { newRound(true); });
      if (isStandalone && scopeSelect) {
        scopeSelect.addEventListener('change', function () {
          activeScope = scopeSelect.value;
          if (!resolveScope(activeScope)) return;
          newRound(false);
          try {
            if (window.history && history.replaceState) {
              history.replaceState(null, '', '?scope=' + encodeURIComponent(activeScope) + '#quiz-app');
            }
          } catch (e) { /* 本地 file:// 打开时不改地址栏 */ }
        });
      }
      newRound(false);
    }

    Array.prototype.forEach.call(apps, mountQuiz);
  })();
})();
