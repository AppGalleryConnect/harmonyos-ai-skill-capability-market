import { createHash } from 'node:crypto';

// 渲染校验和本机预览共用同一段固定代码，工程数据只进入 HTML。
const source = `const sections = Array.from(document.querySelectorAll('.word-nav-link'), link => ({
  link, target: document.getElementById(link.hash.slice(1))
})).filter(section => section.target);
let active;
function updateNavigation() {
  let current = sections[0];
  for (const section of sections) {
    if (section.target.getBoundingClientRect().top <= 120) current = section;
  }
  // 文档末尾可能有多个标题无法滚到视口顶部，优先保留用户跳转到的可见章节。
  if (window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1) {
    current = sections.find(({ link, target }) => link.hash === location.hash && target.getBoundingClientRect().top >= 0)
      || sections[sections.length - 1];
  }
  if (current === active) return;
  if (active) active.link.removeAttribute('aria-current');
  current.link.setAttribute('aria-current', 'location');
  active = current;
}
for (const input of document.querySelectorAll('.dependency-reason input')) {
  const notes = document.getElementById(input.getAttribute('aria-controls'));
  if (!notes) continue;
  const row = notes.closest('tr');
  const sync = () => {
    row.dataset.expanded = String(input.checked);
  };
  input.addEventListener('change', sync);
  sync();
}
window.addEventListener('scroll', updateNavigation, { passive: true });
window.addEventListener('resize', updateNavigation);
window.addEventListener('hashchange', updateNavigation);
window.addEventListener('pageshow', updateNavigation);
updateNavigation();

for (const toolbar of document.querySelectorAll('.scan-table > .scan-actions')) {
  toolbar.addEventListener('click', event => {
    const button = event.target.closest('button[data-expand]');
    if (!button) return;
    for (const fold of toolbar.parentElement.querySelectorAll('.scan-entry details')) {
      fold.open = button.dataset.expand === 'true';
    }
  });
  const select = toolbar.querySelector('select');
  if (select) {
    const apply = () => {
      let count = 0;
      for (const entry of toolbar.parentElement.querySelectorAll('.scan-entry')) {
        let visible = 0;
        for (const row of entry.querySelectorAll('tr[data-outcome]')) {
          row.hidden = Boolean(select.value && row.dataset.outcome !== select.value);
          if (!row.hidden) visible++;
        }
        entry.hidden = !visible;
        count += visible;
      }
      toolbar.querySelector('[role=status]').textContent = '显示 ' + count + ' 处';
    };
    select.addEventListener('change', apply);
    apply();
    const reveal = () => {
      const target = document.getElementById(location.hash.slice(1));
      const entry = target?.closest('.scan-entry');
      if (!entry || !toolbar.parentElement.contains(entry)) return;
      if (entry.hidden || target.hidden) { select.value = ''; apply(); }
      entry.querySelector('details').open = true;
      target.scrollIntoView({ block:'start' });
    };
    window.addEventListener('hashchange', reveal);
    reveal();
  }
  toolbar.hidden = false;
}`;

export const scanScript = `<script>${source}</script>`;
export const scanScriptHash = createHash('sha256').update(source).digest('base64');
