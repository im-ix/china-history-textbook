// 分板块小测题库：从每一课自己的速览、基础知识、人物、大事记、原因分析和综合题生成。
// 每题都绑定到具体一课；同一课内的答案与干扰项去重，避免“一题多解”。
const cnNums = ['一', '二', '三', '四', '五', '六', '七', '八'];
const strip = (s) => String(s ?? '').trim().replace(/[\s\u3000，。；：、,.;:!?！？“”"'‘’（）()《》〈〉「」『』—…·•\-－]/g, '');

export function quickLabels(c) {
  if (c.id === 'xinhai') return { founder: '主要领导人', capital: '临时政府所在地', endCause: '结局' };
  if (c.id === 'new-china') return { founder: '领导者', capital: '首都', endCause: '发展' };
  return { founder: '建立者', capital: '都城', endCause: '为何结束' };
}

function chapterLabel(v, c, no) {
  return `第${cnNums[v.num - 1] ?? v.num}册 · 第${no}课 ${c.name}`;
}

function volumeLabel(v) {
  return `第${cnNums[v.num - 1] ?? v.num}册 · ${v.title}（全册综合）`;
}

// correct 先放第一项，a 为 0；页面作答时会再随机打乱选项。
function pickDistractors(correct, groups, banned) {
  const seen = new Set([strip(correct)]);
  for (const value of banned || []) seen.add(strip(value));
  const out = [];
  for (const group of groups) {
    for (const raw of group) {
      const value = String(raw ?? '').trim();
      const key = strip(value);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(value);
      if (out.length === 3) return out;
    }
  }
  return out;
}

function validateQuestion(q, where, errors) {
  if (!q || typeof q.q !== 'string' || !q.q.trim()) {
    errors.push(`${where}：题目文字为空`);
    return false;
  }
  if (!Array.isArray(q.options) || q.options.length !== 4) {
    errors.push(`${where}：题目必须有 4 个选项`);
    return false;
  }
  if (q.options.some((o) => typeof o !== 'string' || !o.trim())) {
    errors.push(`${where}：选项不能为空`);
    return false;
  }
  if (new Set(q.options.map(strip)).size !== 4) {
    errors.push(`${where}：选项重复`);
    return false;
  }
  if (!Number.isInteger(q.a) || q.a < 0 || q.a >= 4) {
    errors.push(`${where}：答案索引错误`);
    return false;
  }
  if (typeof q.why !== 'string' || !q.why.trim()) {
    errors.push(`${where}：缺少解析`);
    return false;
  }
  if (typeof q.type !== 'string' || !q.type.trim()) {
    errors.push(`${where}：缺少题目类型`);
    return false;
  }
  return true;
}

export function buildQuizBank(vols, curatedQuiz = []) {
  const errors = [];
  const entries = [];
  const byId = new Map();
  for (const v of vols) {
    v.chapters.forEach((c, index) => {
      const entry = { v, c, no: index + 1 };
      entries.push(entry);
      byId.set(c.id, entry);
    });
  }

  const bank = { total: 0, chapters: {}, volumes: {} };
  for (const entry of entries) {
    const { v, c, no } = entry;
    bank.chapters[c.id] = {
      id: c.id,
      name: c.name,
      vol: v.num,
      no,
      label: chapterLabel(v, c, no),
      questions: []
    };
  }

  const addMc = (target, { type, q, correct, groups, banned, why }) => {
    const ds = pickDistractors(correct, groups, banned);
    if (ds.length !== 3) {
      errors.push(`${target.label}：生成“${type}”题失败，干扰项不足`);
      return;
    }
    target.questions.push({ type, q, options: [String(correct), ...ds], a: 0, why });
  };

  const allPeople = entries.flatMap((entry) => entry.c.people.map((p) => ({ ...p, entry })));
  const allEvents = entries.flatMap((entry) => entry.c.events.map((e) => ({ ...e, entry })));
  const allFacts = entries.flatMap((entry) => entry.c.facts.map(([key, val]) => ({ key, val, entry })));
  const allQuick = entries.filter((entry) => entry.c.quick).map((entry) => ({ entry, quick: entry.c.quick }));
  const allTransitions = entries.filter((entry) => entry.c.transition).map((entry) => ({ entry, t: entry.c.transition }));

  for (const entry of entries) {
    const { v, c } = entry;
    const target = bank.chapters[c.id];
    const others = entries.filter((e) => e !== entry);
    const sameVol = others.filter((e) => e.v === v);
    const peopleIn = (list) => list.flatMap((e) => e.c.people);
    const eventsIn = (list) => list.flatMap((e) => e.c.events);

    /* 人物卡片：把人物角色作为线索，选出对应人物。同课同角色会造成歧义，跳过。 */
    const roleCounts = new Map();
    for (const p of c.people) {
      const k = strip(p.role);
      roleCounts.set(k, (roleCounts.get(k) || 0) + 1);
    }
    for (const p of c.people) {
      if (roleCounts.get(strip(p.role)) > 1) continue;
      const usable = (o) => strip(o.role) !== strip(p.role);
      addMc(target, {
        type: '人物卡片',
        q: `本课“人物卡片”中，对应介绍“${p.role}”的是谁？`,
        correct: p.name,
        groups: [
          c.people.filter((o) => o !== p && usable(o)).map((o) => o.name),
          peopleIn(sameVol).filter(usable).map((o) => o.name),
          allPeople.filter((o) => usable(o)).map((o) => o.name)
        ],
        why: `${p.name}：${p.text}`
      });
    }

    /* 大事记：一般问“某年发生了什么”；同课有两个事件在同年时，改问“事件发生在何时”。 */
    const dateCounts = new Map();
    for (const e of c.events) {
      const k = strip(e.date);
      dateCounts.set(k, (dateCounts.get(k) || 0) + 1);
    }
    const currentTitles = c.events.map((e) => e.title);
    const currentDates = c.events.map((e) => e.date);
    for (const e of c.events) {
      const why = `${e.date}，${e.title}。${e.text}`;
      if (dateCounts.get(strip(e.date)) > 1) {
        addMc(target, {
          type: '大事记',
          q: `本课“大事记”中，“${e.title}”发生在什么时候？`,
          correct: e.date,
          groups: [
            eventsIn(sameVol).map((x) => x.date),
            eventsIn(others).map((x) => x.date)
          ],
          banned: currentDates,
          why
        });
      } else {
        const notSameDate = (x) => strip(x.date) !== strip(e.date);
        addMc(target, {
          type: '大事记',
          q: `本课“大事记”中，${e.date}发生了哪件大事？`,
          correct: e.title,
          groups: [
            eventsIn(sameVol).filter(notSameDate).map((x) => x.title),
            eventsIn(others).filter(notSameDate).map((x) => x.title)
          ],
          banned: currentTitles,
          why
        });
      }
    }

    /* 基础知识：每张“知识卡片”一题，同课已出现的值不再拿来当干扰项。 */
    const factKeyCounts = new Map();
    for (const [key] of c.facts) {
      const k = strip(key);
      factKeyCounts.set(k, (factKeyCounts.get(k) || 0) + 1);
    }
    const currentFactValues = c.facts.map(([, val]) => val);
    for (const [key, val] of c.facts) {
      if (factKeyCounts.get(strip(key)) > 1) continue;
      const sameKey = (x) => strip(x.key) === strip(key);
      addMc(target, {
        type: '基础知识',
        q: `本课“基础知识”卡片中，“${key}”一栏写的是哪一项？`,
        correct: val,
        groups: [
          allFacts.filter((x) => x.entry !== entry && x.entry.v === v && sameKey(x)).map((x) => x.val),
          allFacts.filter((x) => x.entry !== entry && x.entry.v === v).map((x) => x.val),
          allFacts.filter((x) => x.entry !== entry && sameKey(x)).map((x) => x.val),
          allFacts.filter((x) => x.entry !== entry).map((x) => x.val)
        ],
        banned: currentFactValues,
        why: `${key}：${val}。`
      });
    }

    /* 速览：只问每课速览卡片里实际写的三项。 */
    if (c.quick) {
      const labels = quickLabels(c);
      for (const field of ['founder', 'capital', 'endCause']) {
        const val = c.quick[field];
        if (!val || /^[—\-－]+/.test(val)) continue;
        addMc(target, {
          type: '速览',
          q: `本课“速览”卡片中，“${labels[field]}”是哪一项？`,
          correct: val,
          groups: [
            sameVol.filter((e) => e.c.quick).map((e) => e.c.quick[field]),
            allQuick.filter((x) => x.entry !== entry).map((x) => x.quick[field])
          ],
          banned: Object.values(c.quick),
          why: `${labels[field]}：${val}。`
        });
      }
    }

    /* 原因分析：考因果链的第一步和最后一步，理解事件背后的原因。 */
    if (c.transition) {
      const t = c.transition;
      const firstSteps = allTransitions.filter((x) => x.entry !== entry && x.entry.v === v).map((x) => x.t.chain[0]);
      const lastSteps = allTransitions
        .filter((x) => x.entry !== entry && x.entry.v === v)
        .map((x) => x.t.chain[x.t.chain.length - 1]);
      const allFirst = allTransitions.filter((x) => x.entry !== entry).map((x) => x.t.chain[0]);
      const allLast = allTransitions
        .filter((x) => x.entry !== entry)
        .map((x) => x.t.chain[x.t.chain.length - 1]);
      addMc(target, {
        type: '原因分析',
        q: `本课对“${t.headline}”的原因分析中，因果链的第一步是哪一项？`,
        correct: t.chain[0],
        groups: [firstSteps, allFirst, lastSteps, allLast],
        banned: t.chain,
        why: t.text
      });
      addMc(target, {
        type: '原因分析',
        q: `本课对“${t.headline}”的原因分析中，因果链的最后一步是哪一项？`,
        correct: t.chain[t.chain.length - 1],
        groups: [lastSteps, allLast, firstSteps, allFirst],
        banned: t.chain,
        why: t.text
      });
    }
  }

  /* 保留原有综合题，并让每道题明确归到一课。 */
  for (const q of curatedQuiz) {
    const where = `综合题“${q && q.q ? q.q : '（无题面）'}”`;
    const entry = q && q.ch ? byId.get(q.ch) : null;
    if (!entry) {
      errors.push(`${where}：缺少有效的 ch 章节编号`);
      continue;
    }
    if (q.vol !== entry.v.num) {
      errors.push(`${where}：vol 与章节 ${q.ch} 所在分册不一致`);
      continue;
    }
    const item = { type: q.type || '综合', q: q.q, options: q.options, a: q.a, why: q.why };
    if (validateQuestion(item, where, errors)) bank.chapters[q.ch].questions.push(item);
  }

  for (const entry of entries) {
    const target = bank.chapters[entry.c.id];
    if (target.questions.length < 10) {
      errors.push(`${target.label}：分板块题库不足 10 题（现有 ${target.questions.length} 题）`);
    }
    for (const q of target.questions) validateQuestion(q, target.label, errors);
  }

  for (const v of vols) {
    const chapters = v.chapters.map((c) => bank.chapters[c.id]);
    bank.volumes[v.num] = {
      vol: v.num,
      label: volumeLabel(v),
      questions: chapters.flatMap((c) => c.questions)
    };
  }
  bank.total = Object.values(bank.chapters).reduce((sum, c) => sum + c.questions.length, 0);
  return { bank, errors };
}
