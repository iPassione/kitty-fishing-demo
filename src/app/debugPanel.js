import { AQUARIUM_AFFECTION, BASKET_UPGRADES, BIOMES, CATFISH_SPECIES, MAX_AQUARIUM_SLOTS, ROD_UPGRADES } from '../core/catfishData.js?v=e72585b2';
import { migrateSave } from '../core/gameState.js?v=e72585b2';
import { WEATHERS } from '../core/weatherSystem.js?v=e72585b2';

const EVENTS = [['school', '鱼群'], ['rainbow', '彩虹'], ['bottle', '漂流瓶'], ['meteor', '流星']];

export function createDebugControls({ state, engine, aquariumLife, navigate, openBookStory, inspectScene, replaceSave, setTime, getMythicAssist, setMythicAssist }) {
  function editSave(edits) {
    state.load({ ...state.getSaveSnapshot(), ...edits, lastActiveAt: state.now() });
    state.save();
  }

  function fixtureFish(species, uid, golden = false) {
    return { uid, speciesId: species.id, cm: species.maxCm, caughtAt: state.now(), golden };
  }

  return {
    getTime: () => state.now(),
    setTime(value) {
      const now = typeof value === 'number' ? value : new Date(value).getTime();
      if (!Number.isFinite(new Date(now).getTime()) || now < 0) throw new Error('请选择有效日期');
      setTime(now);
    },
    advanceTime(milliseconds) { this.setTime(state.now() + milliseconds); },
    setWeather: (id) => state.setWeatherOverride(id),
    addCurrency(kind) {
      const amounts = { purrCoins: 1000000, shells: 100000, fishFood: 100 };
      if (!Object.prototype.hasOwnProperty.call(amounts, kind)) throw new Error('无效的货币');
      editSave({ [kind]: state.getSaveSnapshot()[kind] + amounts[kind] });
    },
    setRodLevel(level) { editSave({ rodLevel: Number(level) }); },
    setBasketLevel(level) { editSave({ basketLevel: Number(level) }); },
    getMythicAssist: () => getMythicAssist?.() ?? engine.debugMythicAssist,
    setMythicAssist(enabled) {
      const value = Boolean(enabled);
      if (setMythicAssist) setMythicAssist(value);
      else engine.setDebugMythicAssist(value);
      return value ? '神话鱼降难已开启，下一条神话鱼生效' : '神话鱼降难已关闭';
    },
    unlockBiomes() { editSave({ unlockedBiomes: BIOMES.map((biome) => biome.id) }); },
    switchBiome(id) {
      navigate('fishing');
      if (!state.switchBiome(id)) throw new Error('请先解锁该海域');
      engine.setDebugRarityFilter(null);
    },
    completeBook({ golden = false } = {}) {
      const encyclopedia = {};
      const existing = state.getSaveSnapshot().encyclopedia;
      for (const sp of CATFISH_SPECIES) {
        encyclopedia[sp.id] = { ...existing[sp.id], count: Math.max(30, existing[sp.id]?.count || 0),
          maxCm: Math.max(sp.maxCm, existing[sp.id]?.maxCm || 0), golden: golden ? Math.max(1, existing[sp.id]?.golden || 0) : existing[sp.id]?.golden || 0 };
      }
      editSave({ encyclopedia });
    },
    nextCatch: (id, flags) => engine.setNextCatch(id, flags),
    catchPreview(id, flags) {
      navigate('fishing');
      return engine.showCatchPreview(id, flags);
    },
    triggerEvent(id) {
      navigate('fishing');
      return engine.fishingEvents.forceEvent(id);
    },
    collectEvent(id) {
      const reward = engine.fishingEvents.interact(id);
      if (reward?.id === 'bottle') {
        const { shells, fishFood } = state.getSaveSnapshot();
        editSave({ shells: shells + reward.shells, fishFood: fishFood + reward.food });
      }
      return reward;
    },
    navigate,
    openBookStory,
    inspectScene,
    startCharge() {
      navigate('fishing');
      engine.onPointerDown();
    },
    startReeling(id) {
      navigate('fishing');
      if (!engine.setNextCatch(id)) return false;
      engine.startReeling(false);
      return true;
    },
    setSleeping: (sleeping) => aquariumLife.setSleepOverride(sleeping),
    skipDigestion() {
      const { aquarium } = state.getSaveSnapshot();
      editSave({ aquarium: aquarium.map((fish) => ({ ...fish, fedAt: 0 })) });
    },
    addAffection() {
      const { aquarium } = state.getSaveSnapshot();
      editSave({ aquarium: aquarium.map((fish) => ({ ...fish, affection: Math.min(AQUARIUM_AFFECTION.max, fish.affection + 20) })) });
    },
    fillAquarium({ leaveSpace = false } = {}) {
      const count = leaveSpace ? MAX_AQUARIUM_SLOTS - 1 : MAX_AQUARIUM_SLOTS;
      const aquarium = CATFISH_SPECIES.slice(0, count).map((sp, i) => fixtureFish(sp, `preview_tank_${i}`));
      const showcase = CATFISH_SPECIES.slice(-2).map((sp, i) => fixtureFish(sp, `preview_showcase_${i}`, true));
      editSave({ aquarium, aquariumCapacity: MAX_AQUARIUM_SLOTS, showcase, showcaseSlots: showcase.length });
    },
    fillBasket() {
      const { fishBasket } = state.getSaveSnapshot();
      const species = CATFISH_SPECIES[0];
      const missing = state.getBasketCapacity() - fishBasket.length;
      const next = Array.from({ length: missing }, (_, i) => fixtureFish(species, `preview_basket_${fishBasket.length + i}`));
      editSave({ fishBasket: [...fishBasket, ...next] });
    },
    skipAutoWait() {
      navigate('fishing');
      if (!engine.skipAutoFishingWait()) throw new Error('需要已解锁挂机且鱼篓有空位');
    },
    exportSave() { return JSON.stringify(state.getSaveSnapshot(), null, 2); },
    importSave(raw) {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('存档必须为 JSON 对象');
      const now = Date.now();
      replaceSave({ ...migrateSave(parsed, now), lastActiveAt: now });
    },
    clearSave: () => replaceSave(null),
  };
}

const escapeText = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));
const options = (rows) => rows.map(([value, label]) => `<option value="${escapeText(value)}">${escapeText(label)}</option>`).join('');
const button = (action, label) => `<button type="button" data-action="${action}">${label}</button>`;

export function mountDebugPanel(context) {
  const controls = createDebugControls(context);
  const timing = createFrameTiming();
  let lastRefresh = 0;
  controls.recordFrame = (now) => {
    if (document.hidden) { timing.reset(); return; }
    timing.add(now);
    if (!section.hidden && now - lastRefresh >= 1000) updateTiming(now);
  };
  globalThis.kittyDebug = controls;
  const root = document.createElement('div');
  root.id = 'kitty-debug';
  root.innerHTML = `
    <style>
      #kitty-debug {position:fixed;inset:0 0 auto;z-index:1000;pointer-events:none;color:#402e24;font:14px/1.5 system-ui,sans-serif}
      #kitty-debug * {box-sizing:border-box}
      #kitty-debug button,#kitty-debug input,#kitty-debug select,#kitty-debug textarea {font:inherit;color:inherit}
      #kitty-debug button {cursor:pointer;border:1px solid #b59b83;border-radius:7px;background:#fff9ec;padding:4px 8px}
      #kitty-debug button:hover {background:#f4e0c4}
      #kitty-debug [data-toggle] {position:absolute;top:8px;right:8px;pointer-events:auto;width:34px;height:34px;padding:0;font-size:19px}
      #kitty-debug section {position:absolute;top:48px;right:8px;pointer-events:auto;width:min(418px,calc(100vw - 16px));
        max-height:calc(100dvh - 56px);overflow:auto;background:#fff5e5;border:1px solid #9b8067;border-radius:13px;padding:12px;box-shadow:0 10px 35px #43291955}
      #kitty-debug h2 {margin:0 0 2px;font-size:18px}
      #kitty-debug output {display:block;min-height:21px;margin-bottom:6px;font-size:12px;color:#704b34}
      #kitty-debug fieldset {margin:0 0 6px;padding:5px 8px 7px;border:1px solid #dcc5ac;border-radius:8px}
      #kitty-debug .row {display:flex;flex-wrap:wrap;gap:5px;align-items:center;margin-block:3px}
      #kitty-debug textarea {width:100%;height:52px;display:block;resize:vertical}
      #kitty-debug select,#kitty-debug input[type=datetime-local] {min-width:0;max-width:100%}
    </style>
    <button type="button" data-toggle aria-expanded="false" aria-label="打开调试面板" title="调试面板">⚙</button>
    <section hidden aria-label="调试面板">
      <h2>调试面板</h2><output aria-live="polite">当前标签页使用调试存档</output>
      <output data-frame-time aria-label="帧时间">帧时间 · 等待采样</output>
      <fieldset><legend>时间与天气</legend><div class="row">${button('hour', '+1 小时')}${button('day', '+1 天')}
        <input name="date" type="datetime-local" aria-label="模拟日期时间">${button('date', '设定')}</div>
        <div class="row"><label>天气 <select name="weather">${options([['', '自动'], ...WEATHERS.map((w) => [w.id, w.name])])}</select></label></div></fieldset>
      <fieldset><legend>资源与进度</legend><div class="row">${button('purr', '咕噜币 +100万')}${button('shells', '贝壳币 +10万')}${button('food', '鱼粮 +100')}</div>
        <div class="row"><label>鱼竿 <select name="rod">${options(ROD_UPGRADES.map(({ level }) => [level, level]))}</select></label>
        <label>鱼篓 <select name="basket">${options(BASKET_UPGRADES.map(({ level }) => [level, level]))}</select></label>${button('biomes', '解锁所有海域')}</div>
        <div class="row"><select name="biome" aria-label="前往海域">${options(BIOMES.map((b) => [b.id, b.name]))}</select>${button('biome', '前往')}
        <label><input type="checkbox" name="bookGolden"> 含金色</label>${button('book', '点亮图鉴')}</div></fieldset>
      <fieldset><legend>钓鱼与演出</legend><div class="row"><select name="fish" aria-label="指定鱼种">${options(CATFISH_SPECIES.map((sp) => [sp.id, sp.name]))}</select>
        <label><input type="checkbox" name="golden"> 金色</label><label><input type="checkbox" name="huge"> 特大</label></div>
        <div class="row"><label><input type="checkbox" name="mythicAssist"> 神话鱼降难（下一条神话鱼生效）</label></div>
        <div class="row">${button('next', '指定下一竿')}${button('preview', '查看钓起演出')}</div>
        <div class="row">${EVENTS.map(([id, label]) => button(id, label)).join('')}${button('note', '捞起瓶子')}</div></fieldset>
      <fieldset><legend>生态缸与挂机</legend><div class="row">${button('sleep', '全缸睡觉')}${button('wake', '全缸醒来')}${button('sleepAuto', '恢复作息')}${button('tank', '填充试验鱼')}</div>
        <div class="row">${button('digest', '跳过消化')}${button('affection', '全缸亲密 +20')}${button('fill', '装满鱼篓')}${button('skip', '跳过挂机等待')}</div></fieldset>
      <fieldset><legend>调试存档</legend><textarea name="save" aria-label="存档 JSON" spellcheck="false"></textarea>
        <div class="row">${button('export', '导出并复制')}${button('import', '导入并重载')}${button('clear', '清空调试存档')}</div></fieldset>
    </section>`;
  const section = root.querySelector('section');
  const toggle = root.querySelector('[data-toggle]');
  const status = root.querySelector('output');
  const frameTime = root.querySelector('[data-frame-time]');
  const input = (name) => root.querySelector(`[name="${name}"]`);
  input('rod').value = context.state.getSaveSnapshot().rodLevel;
  input('basket').value = context.state.getSaveSnapshot().basketLevel;
  input('biome').value = context.state.getSaveSnapshot().currentBiomeId;
  input('mythicAssist').checked = controls.getMythicAssist();

  function setOpen(open) {
    section.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? '关闭调试面板' : '打开调试面板');
    if (open) updateTiming(performance.now());
  }
  function updateTiming(now) {
    lastRefresh = now;
    const result = timing.read();
    frameTime.textContent = result
      ? `帧时间 · 平均 ${result.average.toFixed(1)} ms · 最慢 1% ${result.slowest.toFixed(1)} ms`
      : '帧时间 · 等待采样';
  }
  document.addEventListener('visibilitychange', () => timing.reset());
  const flags = () => ({ golden: input('golden').checked, huge: input('huge').checked });
  const operations = {
    hour: () => controls.advanceTime(3600000),
    day: () => controls.advanceTime(86400000),
    date: () => controls.setTime(input('date').value),
    purr: () => controls.addCurrency('purrCoins'),
    shells: () => controls.addCurrency('shells'),
    food: () => controls.addCurrency('fishFood'),
    biomes: controls.unlockBiomes,
    biome: () => { controls.switchBiome(input('biome').value); setOpen(false); },
    book: () => controls.completeBook({ golden: input('bookGolden').checked }),
    next: () => { controls.nextCatch(input('fish').value, flags()); setOpen(false); },
    preview: () => { controls.catchPreview(input('fish').value, flags()); setOpen(false); },
    ...Object.fromEntries(EVENTS.map(([id]) => [id, () => { controls.triggerEvent(id); setOpen(false); }])),
    note: () => {
      if (!controls.collectEvent('bottle')) throw new Error('水面没有可捞的漂流瓶');
      setOpen(false);
    },
    sleep: () => { controls.setSleeping(true); controls.navigate('aquarium'); setOpen(false); },
    wake: () => { controls.setSleeping(false); controls.navigate('aquarium'); setOpen(false); },
    sleepAuto: () => controls.setSleeping(null),
    tank: controls.fillAquarium,
    digest: controls.skipDigestion,
    affection: controls.addAffection,
    fill: controls.fillBasket,
    skip: () => { controls.skipAutoWait(); setOpen(false); },
    async export() {
      const text = controls.exportSave();
      input('save').value = text;
      input('save').select();
      try {
        await navigator.clipboard.writeText(text);
        return '已复制 JSON';
      } catch {
        return '已选中 JSON，可手动复制';
      }
    },
    import: () => controls.importSave(input('save').value),
    clear: () => { if (globalThis.confirm('清空当前标签页的调试存档？')) controls.clearSave(); },
  };
  toggle.addEventListener('click', () => setOpen(section.hidden));
  root.addEventListener('click', async (event) => {
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (!action) return;
    try { status.textContent = await operations[action]() || '已应用'; }
    catch (error) { status.textContent = error.message; }
  });
  root.addEventListener('change', (event) => {
    const { name, value } = event.target;
    if (name === 'rod') controls.setRodLevel(value);
    if (name === 'basket') controls.setBasketLevel(value);
    if (name === 'weather') controls.setWeather(value);
    if (name === 'mythicAssist') status.textContent = controls.setMythicAssist(event.target.checked);
  });
  document.body.append(root);
}

export function createFrameTiming() {
  const samples = new Float64Array(600);
  let previous = null;
  let cursor = 0;
  let count = 0;
  return {
    reset() { previous = null; },
    add(time) {
      if (previous !== null && time > previous) {
        samples[cursor] = time - previous;
        cursor = (cursor + 1) % samples.length;
        count = Math.min(count + 1, samples.length);
      }
      previous = time;
    },
    read() {
      if (!count) return null;
      const sorted = samples.slice(0, count).sort();
      const slowCount = Math.ceil(count * 0.01);
      return {
        average: sorted.reduce((sum, value) => sum + value, 0) / count,
        slowest: sorted.slice(count - slowCount).reduce((sum, value) => sum + value, 0) / slowCount,
      };
    },
  };
}
