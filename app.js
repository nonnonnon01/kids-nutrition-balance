const STORAGE_KEY = 'nutrition-app-records';
let foodsData = null;
let todayRecord = {};

const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const loadRecords = () => {
  const raw = localStorage.getItem(STORAGE_KEY);
  return raw ? JSON.parse(raw) : {};
};

const saveRecords = (records) => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
};

const getTodayRecord = () => {
  const records = loadRecords();
  return records[todayKey()] || {};
};

const updateTodayRecord = (record) => {
  const records = loadRecords();
  records[todayKey()] = record;
  saveRecords(records);
};

async function init() {
  const res = await fetch('data/foods.json?v=' + Date.now());
  foodsData = await res.json();
  todayRecord = getTodayRecord();

  renderDate();
  renderFoodCategories();
  renderAll();

  document.getElementById('reset-btn').addEventListener('click', () => {
    if (confirm('今日の記録をリセットしますか？')) {
      todayRecord = {};
      updateTodayRecord(todayRecord);
      renderAll();
      renderFoodCategories();
    }
  });
}

function renderDate() {
  const d = new Date();
  const days = ['日', '月', '火', '水', '木', '金', '土'];
  const dateStr = `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日（${days[d.getDay()]}）`;
  document.getElementById('today-date').textContent = dateStr;
}

function renderFoodCategories() {
  const container = document.getElementById('food-categories');
  container.innerHTML = '';

  Object.entries(foodsData.categories).forEach(([catName, catData]) => {
    const group = document.createElement('div');
    group.className = 'category-group';

    const label = document.createElement('div');
    label.className = 'category-label';
    label.textContent = catName;
    label.style.color = catData.color;
    group.appendChild(label);

    const grid = document.createElement('div');
    grid.className = 'food-grid';

    catData.items.forEach((food) => {
      const btn = document.createElement('button');
      btn.className = 'food-btn';
      const count = todayRecord[food.name] || 0;
      if (count > 0) btn.classList.add('selected');

      btn.innerHTML = `
        <div class="food-emoji">${food.emoji}</div>
        <div class="food-name">${food.name}</div>
        ${count > 0 ? `<div class="count-badge">${count}</div>` : ''}
      `;

      btn.addEventListener('click', () => {
        todayRecord[food.name] = (todayRecord[food.name] || 0) + 1;
        updateTodayRecord(todayRecord);
        renderFoodCategories();
        renderAll();
      });

      btn.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (todayRecord[food.name]) {
          todayRecord[food.name]--;
          if (todayRecord[food.name] <= 0) delete todayRecord[food.name];
          updateTodayRecord(todayRecord);
          renderFoodCategories();
          renderAll();
        }
      });

      let pressTimer;
      btn.addEventListener('touchstart', () => {
        pressTimer = setTimeout(() => {
          if (todayRecord[food.name]) {
            todayRecord[food.name]--;
            if (todayRecord[food.name] <= 0) delete todayRecord[food.name];
            updateTodayRecord(todayRecord);
            renderFoodCategories();
            renderAll();
          }
        }, 600);
      });
      btn.addEventListener('touchend', () => clearTimeout(pressTimer));
      btn.addEventListener('touchmove', () => clearTimeout(pressTimer));

      grid.appendChild(btn);
    });

    group.appendChild(grid);
    container.appendChild(group);
  });
}

function calculateNutrients() {
  const totals = {};
  Object.keys(foodsData.targets).forEach((k) => (totals[k] = 0));

  Object.entries(todayRecord).forEach(([foodName, count]) => {
    const food = findFood(foodName);
    if (!food) return;
    Object.entries(food.nutrients).forEach(([nutrient, amount]) => {
      if (totals[nutrient] !== undefined) {
        totals[nutrient] += amount * count;
      }
    });
  });

  return totals;
}

function findFood(name) {
  for (const cat of Object.values(foodsData.categories)) {
    const found = cat.items.find((f) => f.name === name);
    if (found) return found;
  }
  return null;
}

function renderNutritionBars() {
  const totals = calculateNutrients();
  const container = document.getElementById('nutrition-bars');
  container.innerHTML = '';

  Object.entries(foodsData.targets).forEach(([nutrient, target]) => {
    const value = totals[nutrient] || 0;
    const percent = Math.min(Math.round((value / target) * 100), 100);
    let barClass = 'low';
    if (percent >= 80) barClass = 'high';
    else if (percent >= 50) barClass = 'mid';

    const row = document.createElement('div');
    row.className = 'nutrient-row';
    row.innerHTML = `
      <div class="nutrient-name">${nutrient}</div>
      <div class="bar-container">
        <div class="bar-fill ${barClass}" style="width: ${percent}%"></div>
      </div>
      <div class="nutrient-percent">${percent}%</div>
    `;
    container.appendChild(row);
  });
}

function calculateScore() {
  const totals = calculateNutrients();
  const targets = foodsData.targets;
  const percents = Object.keys(targets).map((k) => Math.min((totals[k] || 0) / targets[k], 1));
  const avg = percents.reduce((a, b) => a + b, 0) / percents.length;
  return Math.round(avg * 100);
}

function renderScore() {
  const score = calculateScore();
  document.getElementById('score-value').textContent = score;
}

function renderSuggestion() {
  const totals = calculateNutrients();
  const targets = foodsData.targets;

  const shortages = Object.entries(targets)
    .map(([k, target]) => ({ name: k, ratio: (totals[k] || 0) / target }))
    .filter((n) => n.ratio < 0.5)
    .sort((a, b) => a.ratio - b.ratio);

  const suggestionEl = document.getElementById('suggestion');

  if (Object.keys(todayRecord).length === 0) {
    suggestionEl.textContent = 'まずは今日食べたものを選んでみましょう！';
    return;
  }

  if (shortages.length === 0) {
    suggestionEl.innerHTML = '🌟 バランスばっちり！素晴らしいごはんでした。この調子を続けましょう。';
    return;
  }

  const tips = {
    '炭水化物': 'ごはんやパン、うどんなどをプラス',
    'タンパク質': 'お肉、魚、たまご、豆腐などをプラス',
    'ビタミン': '緑黄色野菜や果物をプラス',
    'カルシウム': '牛乳、ヨーグルト、チーズをプラス',
    '食物繊維': '野菜、きのこ、海藻をプラス',
    '鉄分': 'ほうれん草、赤身のお肉、レバーをプラス'
  };

  const top2 = shortages.slice(0, 2);
  const msg = top2.map((s) => `<b>${s.name}</b>：${tips[s.name]}`).join('<br>');
  suggestionEl.innerHTML = `明日は特にこの栄養を意識しましょう：<br>${msg}`;
}

function renderWeeklyRecord() {
  const records = loadRecords();
  const container = document.getElementById('weekly-record');
  container.innerHTML = '';

  const today = new Date();
  const dayLabels = ['日', '月', '火', '水', '木', '金', '土'];
  const startOfWeek = new Date(today);
  startOfWeek.setDate(today.getDate() - today.getDay());

  for (let i = 0; i < 7; i++) {
    const d = new Date(startOfWeek);
    d.setDate(startOfWeek.getDate() + i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const isToday = key === todayKey();
    const isFuture = d > today;

    const cell = document.createElement('div');
    cell.className = 'day-cell';
    if (isToday) cell.classList.add('today');

    let mark = '−';
    let markClass = 'mark-none';

    if (records[key] && Object.keys(records[key]).length > 0) {
      const savedRecord = todayRecord;
      todayRecord = records[key];
      const score = calculateScore();
      todayRecord = savedRecord;

      if (score >= 70) { mark = '◎'; markClass = 'mark-good'; }
      else if (score >= 40) { mark = '○'; markClass = 'mark-mid'; }
      else { mark = '△'; markClass = 'mark-bad'; }
    } else if (isFuture) {
      mark = '';
    }

    cell.innerHTML = `
      <div class="day-label">${dayLabels[i]}</div>
      <div class="day-mark ${markClass}">${mark}</div>
    `;
    container.appendChild(cell);
  }
}

function renderAll() {
  renderNutritionBars();
  renderScore();
  renderSuggestion();
  renderWeeklyRecord();
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}

init();
