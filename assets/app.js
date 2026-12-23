/* 中华历史八册 — 交互脚本（无依赖，离线可用）
   1. 深浅色主题切换（记忆在本机 localStorage）
   2. 分册页阅读进度条 + 目录当前位置高亮
   3. 朝代速查即时过滤
   4. 闯关小测：随机抽题、即时反馈、成绩页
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

  /* ---------- 4. 闯关小测 ---------- */
  (function () {
    var app = doc.getElementById('quiz-app');
    if (!app) return;
    var dataEl = doc.getElementById('quiz-data');
    var all = [];
    try { all = JSON.parse(dataEl.textContent); } catch (e) { all = []; }
    if (!Array.isArray(all) || !all.length) return;

    var ROUND = Math.min(10, all.length);
    var progressEl = doc.getElementById('quiz-progress');
    var scoreEl = doc.getElementById('quiz-score');
    var barEl = doc.getElementById('quiz-bar-fill');
    var bodyEl = doc.getElementById('quiz-body');
    var restartBtn = doc.getElementById('quiz-restart');

    var round = [];
    var index = 0;
    var correct = 0;
    var locked = false;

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
    function setTop() {
      progressEl.textContent = '第 ' + Math.min(index + 1, ROUND) + ' / ' + ROUND + ' 题';
      scoreEl.textContent = '已答对 ' + correct + ' 题';
    }
    function scrollToQuiz() {
      app.scrollIntoView({ behavior: motion, block: 'start' });
    }

    function newRound(scroll) {
      round = shuffle(all).slice(0, ROUND).map(function (item) {
        var options = shuffle(item.options.map(function (text, i) {
          return { text: text, ok: i === item.a };
        }));
        return { vol: item.vol, q: item.q, why: item.why, options: options };
      });
      index = 0;
      correct = 0;
      locked = false;
      renderQuestion(false);
      if (scroll) scrollToQuiz();
    }

    function renderQuestion(moveFocus) {
      locked = false;
      bodyEl.textContent = '';
      var item = round[index];
      var card = el('div', 'quiz-card');

      card.appendChild(el('p', 'eyebrow', '第 ' + item.vol + ' 册 · 单选题'));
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
      var nextBtn = el('button', 'btn btn-primary', '下一题 →');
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
        app.scrollIntoView({ behavior: motion, block: 'start' });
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
      box.appendChild(el('p', 'eyebrow', '本轮成绩'));
      var num = el('p', 'quiz-result-num');
      num.appendChild(el('strong', null, String(correct)));
      num.appendChild(el('span', null, '/ ' + ROUND));
      box.appendChild(num);

      var title, text;
      if (correct >= 9) {
        title = '历史小学霸，了不起！';
        text = '你答对了 ' + correct + ' 道题。现在，你可以试着给同学讲讲每一册的“为什么更替”了。';
      } else if (correct >= 7) {
        title = '很不错，再来一次会更好！';
        text = '大部分知识你已经记住了。答错的地方回到书里再读一遍，你会记得更牢。';
      } else if (correct >= 5) {
        title = '已经记住不少啦，继续加油！';
        text = '试着回到教材，把错题涉及的那一课再读一遍，然后换一组题再来一次。';
      } else {
        title = '别灰心，回书里找找答案吧。';
        text = '历史不是死记硬背。先把八册目录读一遍，再来闯关，你一定会进步。';
      }
      box.appendChild(el('h2', null, title));
      box.appendChild(el('p', 'quiz-result-text', text));

      var actions = el('div', 'quiz-result-actions');
      var again = el('button', 'btn btn-primary', '再来一组');
      again.type = 'button';
      again.addEventListener('click', function () { newRound(true); });
      var back = el('a', 'btn btn-ghost', '回到目录温习');
      back.href = 'index.html#books';
      actions.appendChild(again);
      actions.appendChild(back);
      box.appendChild(actions);
      bodyEl.appendChild(box);
      again.focus({ preventScroll: true });
      scrollToQuiz();
    }

    restartBtn.addEventListener('click', function () { newRound(true); });
    newRound(false);
  })();
})();
