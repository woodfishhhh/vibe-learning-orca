# Orca 原生内联交互白板参考模板（`orca-chat-visuals`）

在 `ORCA_CHAT_SCRATCH_DIR` 存在时，按以下结构生成 `vl-<slug>-<4位随机>.html`（完全自包含、无外链、无 `100vh`、无外层边距与外边框、不重定义 `:root` 内 Orca token）。

## 1. 基础骨架与主题变量约定

```html
<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>概念图题</title>
<style>
  /* 仅定义 --vl-* 局部辅助色，严禁在 :root 覆盖 --background/--foreground/--card 等 Orca 内置 token */
  :root {
    --vl-highlight: #eab308;
    --vl-highlight-soft: rgba(234, 179, 8, 0.16);
    --vl-ok: #16a34a;
    --vl-ok-soft: rgba(22, 163, 74, 0.12);
    --vl-err-soft: rgba(220, 38, 38, 0.10);
  }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: var(--background, #ffffff);
    color: var(--foreground, #171717);
    font-family: var(--font-sans, system-ui, -apple-system, "Segoe UI", sans-serif);
    line-height: 1.5;
  }
  /* 外层不加 max-width、不居中、不加外边框或外边距 */
  .vl-board {
    width: 100%;
  }
  .vl-panel {
    background: var(--card, #f8fafc);
    color: var(--card-foreground, #171717);
    border: 1px solid var(--border, #e2e8f0);
    border-radius: var(--radius, 8px);
    padding: 16px;
  }
  .vl-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-top: 12px;
    flex-wrap: wrap;
  }
  .vl-btn {
    appearance: none;
    border: 1px solid var(--border, #e2e8f0);
    background: var(--secondary, #f1f5f9);
    color: var(--secondary-foreground, #0f172a);
    border-radius: var(--radius, 8px);
    padding: 6px 14px;
    font-size: 14px;
    cursor: pointer;
  }
  .vl-btn-primary {
    background: var(--primary, #2563eb);
    color: var(--primary-foreground, #ffffff);
    border-color: var(--primary, #2563eb);
  }
  .vl-btn:hover:not(:disabled) {
    background: var(--accent, #eff6ff);
    color: var(--accent-foreground, #1e40af);
  }
  .vl-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .vl-dots {
    display: flex;
    gap: 6px;
    align-items: center;
    font-size: 13px;
    color: var(--muted-foreground, #64748b);
  }
  .vl-dot {
    width: 8px;
    height: 8px;
    border-radius: 999px;
    background: var(--border, #cbd5e1);
    cursor: pointer;
  }
  .vl-dot.active {
    width: 20px;
    background: var(--primary, #2563eb);
  }

  /* 分步显隐与淡化规则：旧步骤变淡，当前步骤高亮，未来步骤隐藏 */
  [data-step] { transition: opacity 0.22s ease; }
  [data-step].vl-hidden { display: none; }
  [data-step].vl-past { opacity: 0.38; }
  [data-step].vl-current { opacity: 1; }
  [data-step-only].vl-hidden { display: none; }
</style>
</head>
<body>
  <div class="vl-board">
    <div class="vl-panel">
      <svg viewBox="0 0 640 320" style="width:100%;height:auto;display:block;" aria-label="概念原理分步白板">
        <defs>
          <marker id="vl-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--foreground, #171717)"/>
          </marker>
        </defs>
        <!-- 第 1 步起常驻的基础对象（不加 data-step 则第 1 页起一直在） -->
        <!-- 第 2 步变化：<g data-step="2"> ... </g> -->
        <!-- 仅第 2 步高亮的黄圈：<ellipse data-step-only="2" ... stroke="var(--vl-highlight)" fill="none" stroke-width="2.5" stroke-dasharray="5 3"/> -->
      </svg>

      <div class="vl-toolbar">
        <div style="display:flex;gap:8px;">
          <button type="button" class="vl-btn" id="vl-prev">上一步</button>
          <button type="button" class="vl-btn vl-btn-primary" id="vl-next">下一步</button>
        </div>
        <div class="vl-dots" id="vl-dots"></div>
      </div>
    </div>
  </div>

<script>
(() => {
  const totalSteps = 4; // 按实际步骤数修改（建议 3~7）
  let current = 1;

  const stepNodes = Array.from(document.querySelectorAll('[data-step]'));
  const onlyNodes = Array.from(document.querySelectorAll('[data-step-only]'));
  const prevBtn = document.getElementById('vl-prev');
  const nextBtn = document.getElementById('vl-next');
  const dotsWrap = document.getElementById('vl-dots');

  function render() {
    stepNodes.forEach(el => {
      const s = Number(el.dataset.step);
      el.classList.remove('vl-hidden', 'vl-past', 'vl-current');
      if (current < s) el.classList.add('vl-hidden');
      else if (current === s) el.classList.add('vl-current');
      else el.classList.add('vl-past');
    });
    onlyNodes.forEach(el => {
      const s = Number(el.dataset.stepOnly);
      el.classList.toggle('vl-hidden', current !== s);
    });
    prevBtn.disabled = current <= 1;
    nextBtn.disabled = current >= totalSteps;
    dotsWrap.innerHTML = '';
    for (let i = 1; i <= totalSteps; i++) {
      const dot = document.createElement('span');
      dot.className = 'vl-dot' + (i === current ? ' active' : '');
      dot.title = `第 ${i} 步`;
      dot.onclick = () => { current = i; render(); };
      dotsWrap.appendChild(dot);
    }
    const label = document.createElement('span');
    label.style.marginLeft = '6px';
    label.textContent = `${current} / ${totalSteps}`;
    dotsWrap.appendChild(label);
  }

  prevBtn.onclick = () => { if (current > 1) { current--; render(); } };
  nextBtn.onclick = () => { if (current < totalSteps) { current++; render(); } };
  window.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft' && current > 1) { current--; render(); }
    if (e.key === 'ArrowRight' && current < totalSteps) { current++; render(); }
  });
  render();
})();
</script>
</body>
</html>
```

## 2. 复述纠错（Teach-back）双栏对比规范

当触发复述纠错时，在同一张内联 HTML 里做双栏对比（窄屏自动堆叠为上下两栏）：

```css
.vl-compare {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 16px;
}
```

- **左/上栏「你讲的模型」**：保留用户自己的说法与摆法；讲错的节点边框用 `var(--destructive, #dc2626)`、底色用 `var(--vl-err-soft)` 并附正确大白话；漏掉的关键环节用虚线空框 `stroke-dasharray="6 4"` 写明「这里没讲到：……」。
- **右/下栏「修正后的完整模型」**：尽量沿用左栏位置，只修正错误并补全虚线空框，把改动处用 `var(--vl-highlight)` 或 `var(--primary, #2563eb)` 点亮。

## 3. 输出前自检清单

1. 文件写在 `ORCA_CHAT_SCRATCH_DIR`，文件名符合 `vl-<slug>-<4位随机>.html`，大小 `< 512 KB`。
2. 零外部 CDN/字体/网络请求，无 `100vh`，无 `:root` 覆盖 Orca token。
3. 正文单独一行输出 `::orca-visual{file="vl-<slug>-<4位随机>.html" title="<简短中文图题>"}`（不要包在代码块中，不要写路径）。
