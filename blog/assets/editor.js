/**
 * editor.js —— 编辑器工具栏
 *
 * 只操作 textarea 的文本与选区，不引第三方编辑器，保持零依赖。
 * 所有插入都尽量走 document.execCommand('insertText')，这样 Ctrl+Z 还能撤销。
 */
const Editor = (function () {
  const BLOCKS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'];

  function fire(ta) {
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }

  /** 用 execCommand 写入，失败再退回直接改 value */
  function replaceRange(ta, start, end, text, selStart, selEnd) {
    ta.focus();
    ta.setSelectionRange(start, end);
    let ok = false;
    try {
      ok = document.execCommand('insertText', false, text);
    } catch (e) {
      ok = false;
    }
    if (!ok) {
      ta.value = ta.value.slice(0, start) + text + ta.value.slice(end);
    }
    if (typeof selStart === 'number') {
      ta.setSelectionRange(selStart, typeof selEnd === 'number' ? selEnd : selStart);
    }
    fire(ta);
  }

  function wrapSelection(ta, before, after, placeholder) {
    const s = ta.selectionStart;
    const e = ta.selectionEnd;
    const sel = ta.value.slice(s, e);
    const body = sel || placeholder;
    const text = before + body + after;
    const from = s + before.length;
    replaceRange(ta, s, e, text, from, from + body.length);
  }

  /** 选中区域的整行范围 */
  function lineRange(ta, s, e) {
    const v = ta.value;
    let a = v.lastIndexOf('\n', s - 1) + 1;
    let b = v.indexOf('\n', e);
    if (b === -1) b = v.length;
    return [a, b];
  }

  function blockLine(ta, prefix, kind) {
    const s = ta.selectionStart;
    const e = ta.selectionEnd;
    const [a, b] = lineRange(ta, s, e);
    const block = ta.value.slice(a, b);
    if (!block.trim()) {
      // 空行上点列表/引用：直接插入标记
      const p = kind === 'ol' ? '1. ' : prefix;
      replaceRange(ta, a, b, p, a + p.length);
      return;
    }
    const lines = block.split('\n');

    const stripRe = /^(\s*)(?:#{1,6}\s+|>\s?|[-*+]\s+|\d+[.)]\s+)?/;
    const already = lines.every(function (l) {
      if (!l.trim()) return true;
      return new RegExp('^(\\s*)' + prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').trim().replace(/\s+/g, '\\s+')).test(l);
    });

    let n = 1;
    const out = lines.map(function (l) {
      if (!l.trim()) return l;
      const m = l.match(stripRe);
      const lead = m ? m[1] : '';
      const rest = l.slice(m ? m[0].length : 0);
      if (already) return lead + rest; // 再次点击同一格式 = 取消
      const p = kind === 'ol' ? (n++) + '. ' : prefix;
      return lead + p + rest;
    });

    const text = out.join('\n');
    replaceRange(ta, a, b, text, a + text.length);
  }

  function setHeading(ta, level) {
    const s = ta.selectionStart;
    const e = ta.selectionEnd;
    const [a, b] = lineRange(ta, s, e);
    const lines = ta.value.slice(a, b).split('\n');
    const out = lines.map(function (l) {
      const m = l.match(/^(\s*)(#{1,6})\s+(.*)$/);
      if (level === 0) return m ? m[1] + m[3] : l;
      if (m && m[2].length === level) return m[1] + m[3]; // 同级别 → 退回正文
      const rest = m ? m[3] : l.replace(/^\s*/, '');
      return (m ? m[1] : '') + '#'.repeat(level) + ' ' + rest;
    });
    const text = out.join('\n');
    replaceRange(ta, a, b, text, a + text.length);
  }

  function insertBlock(ta, text, caretOffset) {
    const s = ta.selectionStart;
    const v = ta.value;
    const needNl = s > 0 && v[s - 1] !== '\n';
    const body = (needNl ? '\n' : '') + text;
    const pos = s + body.length + (caretOffset || 0);
    replaceRange(ta, s, ta.selectionEnd, body, pos);
  }

  function template(ta, kind) {
    if (kind === 'table') {
      return insertBlock(ta, '| 列 1 | 列 2 |\n| --- | --- |\n| 内容 | 内容 |\n');
    }
    if (kind === 'hr') return insertBlock(ta, '\n---\n');
  }

  function init(opt) {
    const ta = opt.textarea;
    const view = opt.preview;
    const panes = opt.panes;
    let mode = opt.mode || 'edit';
    let timer = null;
    let onChange = opt.onChange || function () {};

    function renderPreview() {
      if (!view) return;
      view.innerHTML = MD.render(ta.value).html;
      view.setAttribute('data-size', sizeSel ? sizeSel.value : 'md');
      view.setAttribute('data-font', fontSel ? fontSel.value : 'sans');
    }

    function schedule() {
      onChange(ta.value);
      if (mode === 'edit') return;
      clearTimeout(timer);
      timer = setTimeout(renderPreview, 160);
    }

    function setMode(m) {
      mode = m;
      panes.className = 'panes' + (m === 'split' ? ' split' : m === 'preview' ? ' m-preview' : ' m-edit');
      document.querySelectorAll('.modes button').forEach(function (b) {
        b.classList.toggle('on', b.dataset.mode === m);
      });
      if (m !== 'edit') renderPreview();
    }

    const sizeSel = document.getElementById('tb-size');
    const fontSel = document.getElementById('tb-font');

    /* ---------- 工具栏按钮 ---------- */
    document.querySelectorAll('.toolbar [data-cmd]').forEach(function (btn) {
      btn.addEventListener('click', function (ev) {
        ev.preventDefault();
        const cmd = btn.dataset.cmd;
        switch (cmd) {
          case 'bold': wrapSelection(ta, '**', '**', '粗体'); break;
          case 'italic': wrapSelection(ta, '*', '*', '斜体'); break;
          case 'strike': wrapSelection(ta, '~~', '~~', '删除线'); break;
          case 'code': wrapSelection(ta, '`', '`', 'code'); break;
          case 'quote': blockLine(ta, '> ', 'quote'); break;
          case 'ul': blockLine(ta, '- ', 'ul'); break;
          case 'ol': blockLine(ta, '1. ', 'ol'); break;
          case 'hr': template(ta, 'hr'); break;
          case 'table': template(ta, 'table'); break;
          case 'link':
            UI.ask('插入链接', { placeholder: 'https://', desc: '选中的文字会变成链接文字。' }).then(function (url) {
              if (!url) return;
              const s = ta.selectionStart;
              const e = ta.selectionEnd;
              const sel = ta.value.slice(s, e) || '链接文字';
              const text = '[' + sel + '](' + url + ')';
              replaceRange(ta, s, e, text, s + 1, s + 1 + sel.length);
            });
            break;
          case 'image':
            UI.ask('插入图片', { placeholder: 'https://图床地址/xx.jpg', desc: '多图床请填一个能长期访问的直链。' }).then(function (url) {
              if (!url) return;
              const s = ta.selectionStart;
              const alt = '图片说明';
              const text = '![' + alt + '](' + url + ')';
              replaceRange(ta, s, ta.selectionEnd, text, s + 2, s + 2 + alt.length);
            });
            break;
          case 'h1': case 'h2': case 'h3': case 'h4': case 'h5': case 'h6':
            setHeading(ta, Number(cmd.slice(1)));
            break;
          case 'p':
            setHeading(ta, 0);
            break;
        }
        schedule();
      });
    });

    const blockSel = document.getElementById('tb-block');
    if (blockSel) {
      blockSel.addEventListener('change', function () {
        setHeading(ta, Number(blockSel.value));
        schedule();
        blockSel.value = '0';
      });
    }

    if (sizeSel) sizeSel.addEventListener('change', renderPreview);
    if (fontSel) fontSel.addEventListener('change', renderPreview);

    document.querySelectorAll('.modes button').forEach(function (b) {
      b.addEventListener('click', function () { setMode(b.dataset.mode); });
    });

    /* ---------- 键盘 ---------- */
    ta.addEventListener('keydown', function (e) {
      const meta = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();

      if (meta && k === 'b') { e.preventDefault(); wrapSelection(ta, '**', '**', '粗体'); schedule(); return; }
      if (meta && k === 'i') { e.preventDefault(); wrapSelection(ta, '*', '*', '斜体'); schedule(); return; }
      if (meta && k === 'k') {
        e.preventDefault();
        document.querySelector('.toolbar [data-cmd="link"]').click();
        return;
      }

      if (e.key === 'Tab') {
        e.preventDefault();
        const s = ta.selectionStart;
        replaceRange(ta, s, ta.selectionEnd, '  ', s + 2);
        schedule();
        return;
      }

      // 回车延续列表 / 引用；空项则退出
      if (e.key === 'Enter' && !e.shiftKey) {
        const s = ta.selectionStart;
        if (s !== ta.selectionEnd) return;
        const before = ta.value.slice(0, s);
        const lineStart = before.lastIndexOf('\n') + 1;
        const line = before.slice(lineStart);
        const m = line.match(/^(\s*)(?:([-*+])|(\d+)([.)])|(>))\s+(.*)$/);
        if (!m) return;
        e.preventDefault();

        if (!m[6].trim()) {
          // 空行 → 去掉标记，退出列表
          replaceRange(ta, lineStart, s, '', lineStart);
          schedule();
          return;
        }

        let marker;
        if (m[2]) marker = m[2] + ' ';
        else if (m[3]) marker = (Number(m[3]) + 1) + m[4] + ' ';
        else marker = '> ';
        const text = '\n' + m[1] + marker;
        replaceRange(ta, s, s, text, s + text.length);
        schedule();
      }
    });

    ta.addEventListener('input', schedule);

    setMode(mode);
    onChange(ta.value);

    return {
      setMode,
      render: renderPreview,
      size: function () { return sizeSel ? sizeSel.value : 'md'; },
      font: function () { return fontSel ? fontSel.value : 'sans'; },
      setStyle: function (st) {
        if (sizeSel && st && st.size) sizeSel.value = st.size;
        if (fontSel && st && st.font) fontSel.value = st.font;
        renderPreview();
      },
      focus: function () { ta.focus(); }
    };
  }

  return { init, wrapSelection, setHeading, blockLine, replaceRange };
})();
