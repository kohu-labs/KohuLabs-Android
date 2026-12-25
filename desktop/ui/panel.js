// The Today window, opened by clicking Kō. The day is read-only for now; the chat goes to his brain on the Worker.
import { invoke, listen } from './bridge.js';
import { chatOf, copyFor, dayKeyNow, dayView, langOf } from './day.js';
import {
  CUSTOM_LOOK_STARTERS,
  applyDesktopLook,
  deriveCustomTokens,
  hexToRgb,
  loadDesktopLook,
  normalizeHex,
  rgbToHex,
  saveDesktopLook,
} from './custom-look.js';

const app = document.getElementById('app'), form = document.getElementById('chat'), input = document.getElementById('ask'), sendButton = document.getElementById('send');
let account = null, day = null, busy = false, offline = false, signing = false, problem = '';
let pending = null, chatError = '', scrollToChat = false; // the form lives outside what render() replaces, so what you're typing survives
let rgbOpen = false, customLook = loadDesktopLook();
applyDesktopLook(customLook);

// Everything from Calendar and Gmail goes in as text, never as HTML.
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'on') el.addEventListener('click', v);
    else if (k === 'onInput') el.addEventListener('input', v);
    else if (k === 'disabled') el.disabled = !!v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v);
  }
  el.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}

function setDesktopLook(next) {
  const activeField = document.activeElement && document.activeElement.getAttribute ? document.activeElement.getAttribute('data-rgb-field') : null;
  const selStart = activeField && typeof document.activeElement.selectionStart === 'number' ? document.activeElement.selectionStart : null;
  customLook = saveDesktopLook(next);
  applyDesktopLook(customLook);
  render();
  if (activeField) {
    const el = app.querySelector(`[data-rgb-field="${activeField}"]`);
    if (el) {
      el.focus();
      if (selStart !== null && typeof el.setSelectionRange === 'function') {
        try { el.setSelectionRange(selStart, selStart); } catch (_) { /* ignore */ }
      }
    }
  }
}

function buildRgbPanel(lang) {
  const isPt = lang === 'pt';
  const active = customLook || CUSTOM_LOOK_STARTERS[0].colors;
  const derived = deriveCustomTokens(active);
  const slots = [
    ['bg', isPt ? 'Fundo' : 'Background'],
    ['surface', isPt ? 'Janelas' : 'Windows'],
    ['brand', isPt ? 'Contorno' : 'Contour'],
  ];
  const patch = (key, hex) => setDesktopLook({ ...active, [key]: hex });
  return h('div', { class: 'rgb-box', 'data-rgb-panel': '1' },
    h('div', { class: 'rgb-box-head' },
      h('strong', {}, isPt ? 'Cores RGB personalizadas' : 'Custom RGB colours'),
      h('span', { class: 'rgb-badge' }, `AA ${derived.inkContrastSurface.toFixed(1)}:1`),
    ),
    h('div', { class: 'rgb-starters' },
      CUSTOM_LOOK_STARTERS.map((s) => {
        const match = Boolean(customLook && customLook.bg === s.colors.bg && customLook.surface === s.colors.surface && customLook.brand === s.colors.brand);
        return h('button', {
          type: 'button',
          class: `rgb-pill${match ? ' on' : ''}`,
          'data-rgb-starter': s.id,
          on: () => setDesktopLook({ ...s.colors }),
        },
        h('span', { class: 'rgb-dots', 'aria-hidden': 'true' },
          h('i', { style: `background:${s.colors.bg}` }),
          h('i', { style: `background:${s.colors.surface}` }),
          h('i', { style: `background:${s.colors.brand}` }),
        ),
        isPt ? s.pt : s.en);
      }),
    ),
    ...slots.map(([key, label]) => {
      const hex = active[key];
      const rgb = hexToRgb(hex);
      return h('div', { class: 'rgb-row' },
        h('label', {}, label),
        h('input', {
          type: 'color',
          value: hex,
          'data-rgb-field': `${key}-color`,
          'aria-label': label,
          onInput: (e) => { const norm = normalizeHex(e.target.value); if (norm) patch(key, norm); },
        }),
        h('input', {
          type: 'text',
          value: hex,
          maxlength: '7',
          'data-rgb-field': `${key}-hex`,
          'aria-label': `${label} hex`,
          onInput: (e) => { const norm = normalizeHex(e.target.value); if (norm) patch(key, norm); },
        }),
        ...(['r', 'g', 'b'].map((ch) => h('span', { class: 'rgb-ch' },
          ch.toUpperCase(),
          h('input', {
            type: 'number',
            min: '0',
            max: '255',
            value: String(rgb[ch]),
            'data-rgb-field': `${key}-${ch}`,
            'aria-label': `${label} ${ch.toUpperCase()}`,
            onInput: (e) => {
              const n = Number(e.target.value);
              if (!Number.isFinite(n)) return;
              const nextRgb = { ...rgb, [ch]: n };
              patch(key, rgbToHex(nextRgb.r, nextRgb.g, nextRgb.b));
            },
          }),
        ))),
      );
    }),
    customLook ? h('div', {}, h('button', { type: 'button', class: 'link', on: () => setDesktopLook(null) }, isPt ? 'Repor predefinição' : 'Reset to default')) : null,
  );
}

function render() {
  const tables = day && day.tables, lang = langOf(tables), t = copyFor(lang);
  document.documentElement.lang = lang;
  form.hidden = !account; input.placeholder = t.askPlaceholder; input.setAttribute('aria-label', t.askPlaceholder); sendButton.textContent = t.ask; sendButton.disabled = !!pending;
  if (!account) {
    const msg = { failed: t.signInFailed, cancelled: t.signInFailed, not_invited: t.notInvited, keyring: t.keyring }[problem];
    app.replaceChildren(h('div', { class: 'signin' }, h('h1', {}, t.signInTitle), h('p', {}, t.signInBody),
      h('button', { class: 'primary', disabled: signing, on: signIn }, signing ? t.signingIn : t.signIn), msg && h('p', { class: 'note warn', role: 'alert' }, msg)));
    return;
  }
  const now = new Date(), v = dayView(tables, now), locale = lang === 'pt' ? 'pt-PT' : 'en-GB';
  const lead = v.current ? ['now', t.now, v.current] : v.next ? ['', t.next, v.next] : null;
  const chat = chatOf(tables, now);
  const shown = pending && !chat.some((m) => m.who === 'user' && m.text === pending) ? [...chat, { id: 'pending', who: 'user', text: pending }] : chat;
  const keptScroll = app.scrollTop;
  const syncTime = day && day.syncedAt ? new Date(day.syncedAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }) : null;
  app.replaceChildren(
    h('header', {}, h('h1', {}, t.title), h('div', { class: 'date' }, now.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' }))),
    lead && h('div', { class: `lead ${lead[0]}` }, h('h2', {}, lead[1]), h('p', {}, lead[2].title), h('small', { class: 'mono' }, `${lead[2].start} · ${lead[2].minutes} ${t.min} · ${lead[2].workspace}`)),
    h('section', {}, h('h2', {}, h('span', {}, t.title), v.items.length ? h('span', {}, t.left(v.left)) : null),
      v.items.length ? h('ul', {}, v.items.map((i) => h('li', { class: `row ${i.status}${i.meeting ? ' meeting' : ''}${i.current ? ' current' : ''}` },
        h('span', { class: 'row-time' }, i.start), h('span', { class: 'row-title' }, i.title),
        h('span', { class: 'tag' }, i.status === 'done' ? t.done : i.status === 'skipped' ? t.skipped : `${i.minutes} ${t.min}`))))
        : h('div', { class: 'empty' }, t.noPlan)),
    v.waiting.length ? h('section', {}, h('h2', {}, h('span', {}, t.waiting), h('span', {}, String(v.waiting.length))),
      h('ul', {}, v.waiting.slice(0, 8).map((f) => h('li', { class: 'wait' }, h('b', {}, f.person), h('span', {}, f.what))))) : null,
    shown.length || pending || chatError ? h('section', { id: 'thread' }, h('h2', {}, h('span', {}, t.chat)), h('div', { class: 'thread', 'aria-live': 'polite' },
      shown.map((m) => h('p', { class: `say ${m.who}` }, m.text)),
      pending ? h('p', { class: 'say ko wait' }, t.thinking) : null,
      chatError ? h('p', { class: 'say ko warn', role: 'alert' }, Object.hasOwn(t.brainErrors, chatError) ? t.brainErrors[chatError] : t.brainErrors.other) : null)) : null,
    rgbOpen ? buildRgbPanel(lang) : null,
    offline ? h('p', { class: 'note warn', role: 'status' }, t.offline) : h('p', { class: 'note' }, t.readOnly),
    h('footer', {}, syncTime && !busy ? h('span', {}, t.synced(syncTime)) : null, h('span', { class: 'sp' }),
      h('button', { class: 'link', on: () => { rgbOpen = !rgbOpen; render(); } }, lang === 'pt' ? 'Cores RGB' : 'RGB colours'),
      h('button', { class: 'link', disabled: busy, on: refresh }, busy ? t.refreshing : t.refresh), h('button', { class: 'link', on: signOut }, t.signOut)),
  );
  if (scrollToChat) { scrollToChat = false; const end = document.getElementById('thread'); if (end) end.scrollIntoView({ block: 'end' }); } else app.scrollTop = keptScroll;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const message = input.value.trim();
  if (!message || pending) return;
  const now = new Date(), tables = day && day.tables;
  const history = chatOf(tables, now).slice(-12).map(({ who, text }) => ({ who, text }));
  input.value = ''; pending = message; chatError = ''; scrollToChat = true; render();
  try {
    await invoke('ask_ko', { question: { message, ...dayKeyNow(now), lang: langOf(tables), history } });
    day = await invoke('get_day').catch(() => day);
  } catch (err) {
    if (String(err) === 'signed_out') account = null;
    else { chatError = String(err); input.value = message; }
  }
  pending = null; scrollToChat = true; render();
  if (account) input.focus();
});

async function signIn() {
  signing = true; problem = ''; render();
  try { account = await invoke('sign_in'); if (account) await refreshDay(); }
  catch (e) { problem = String(e); }
  signing = false; render();
}
async function signOut() { await invoke('sign_out').catch(() => {}); account = null; day = null; render(); }
async function refreshDay(cmd = 'sync_day') {
  busy = true; render();
  try { day = await invoke(cmd); offline = false; }
  catch (e) { if (String(e) === 'signed_out') account = null; else offline = true; }
  busy = false; render();
}
const refresh = () => refreshDay('refresh_day');

listen('day-updated', (d) => { day = d; offline = false; render(); });
listen('auth-changed', (a) => { account = a; if (!a) day = null; render(); });
listen('panel-open', () => { render(); if (account) refreshDay(); });
setInterval(render, 60 * 1000); // the current chunk moves on with the clock

account = await invoke('get_account').catch(() => null);
day = await invoke('get_day').catch(() => null);
render();
