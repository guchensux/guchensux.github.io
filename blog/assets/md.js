/**
 * md.js —— 极简 Markdown 渲染器
 *
 * 设计原则：
 * 1. 先转义再解析，正文里的裸 HTML 一律当文本显示，避免 XSS；
 * 2. 只依赖浏览器原生能力，不引第三方库（也省掉 CDN 供应链风险）；
 * 3. 支持标题/段落/列表/引用/代码块/表格/分割线/图片/链接/行内样式，够写博客。
 */
const MD = (function () {
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ESC[c]);
  }

  /** 只放行安全协议，挡掉 javascript: / data: 之类 */
  function safeUrl(u) {
    const s = String(u).trim();
    if (/^(https?:\/\/|mailto:|\/|\.{1,2}\/|#)/i.test(s)) return s;
    return '#';
  }

  function inline(s) {
    // 图片要先于链接处理，否则 ![x](y) 会被链接规则吃掉
    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, (m, alt, url, title) => {
      return `<img src="${safeUrl(url)}" alt="${alt}"${title ? ` title="${title}"` : ''} loading="lazy">`;
    });
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, (m, txt, url, title) => {
      return `<a href="${safeUrl(url)}" target="_blank" rel="noopener noreferrer"${title ? ` title="${title}"` : ''}>${txt}</a>`;
    });
    s = s.replace(/`([^`\n]+)`/g, '<code>$1</code>');
    s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/__([^_\n]+)__/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    s = s.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
    return s;
  }

  const isHr = (l) => /^\s{0,3}(-{3,}|\*{3,}|_{3,})\s*$/.test(l);
  const isHeading = (l) => /^\s{0,3}(#{1,6})\s+(.*)$/.test(l);
  const isFence = (l) => /^\s{0,3}```/.test(l);
  const isQuote = (l) => /^\s{0,3}>\s?/.test(l);
  const isUl = (l) => /^\s*[-*+]\s+/.test(l);
  const isOl = (l) => /^\s*\d+[.)]\s+/.test(l);
  const isTableSep = (l) => /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(l) && l.indexOf('|') >= 0 && l.indexOf('-') >= 0;

  function splitRow(l) {
    let s = l.trim();
    if (s.startsWith('|')) s = s.slice(1);
    if (s.endsWith('|')) s = s.slice(0, -1);
    return s.split('|').map((c) => c.trim());
  }

  function listHtml(items) {
    // items: [{ indent, ordered, text }]
    let html = '';
    const stack = [];
    let lastIndent = -1;

    for (const it of items) {
      if (stack.length === 0) {
        html += it.ordered ? '<ol>' : '<ul>';
        stack.push({ indent: it.indent, tag: it.ordered ? 'ol' : 'ul' });
      } else if (it.indent > stack[stack.length - 1].indent) {
        html += it.ordered ? '<ol>' : '<ul>';
        stack.push({ indent: it.indent, tag: it.ordered ? 'ol' : 'ul' });
      } else if (it.indent < stack[stack.length - 1].indent) {
        while (stack.length > 1 && it.indent < stack[stack.length - 1].indent) {
          html += `</li></${stack.pop().tag}>`;
        }
        html += '</li>';
      } else {
        html += '</li>';
      }
      html += `<li>${inline(esc(it.text))}`;
      lastIndent = it.indent;
    }
    while (stack.length) {
      html += `</li></${stack.pop().tag}>`;
    }
    return html;
  }

  /**
   * @param {string} src markdown 原文
   * @returns {{html:string, toc:Array<{level:number,text:string,id:string}>}}
   */
  function render(src) {
    const lines = String(src == null ? '' : src).replace(/\r\n?/g, '\n').split('\n');
    const out = [];
    const toc = [];
    let hIndex = 0;
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      // 空行
      if (/^\s*$/.test(line)) {
        i++;
        continue;
      }

      // 代码块
      if (isFence(line)) {
        const lang = line.replace(/^\s*```/, '').trim();
        const buf = [];
        i++;
        while (i < lines.length && !/^\s*```/.test(lines[i])) {
          buf.push(lines[i]);
          i++;
        }
        i++; // 跳过结束栅栏
        out.push(
          `<pre class="code"><code${lang ? ` data-lang="${esc(lang)}"` : ''}>${esc(buf.join('\n'))}</code></pre>`
        );
        continue;
      }

      // 标题
      const h = line.match(/^\s{0,3}(#{1,6})\s+(.*)$/);
      if (h) {
        const level = h[1].length;
        const text = h[2].trim();
        const id = `h-${hIndex++}`;
        toc.push({ level, text: text.replace(/[`*_~]/g, ''), id });
        out.push(`<h${level} id="${id}">${inline(esc(text))}</h${level}>`);
        i++;
        continue;
      }

      // 分割线
      if (isHr(line)) {
        out.push('<hr>');
        i++;
        continue;
      }

      // 引用
      if (isQuote(line)) {
        const buf = [];
        while (i < lines.length && isQuote(lines[i])) {
          buf.push(lines[i].replace(/^\s{0,3}>\s?/, ''));
          i++;
        }
        out.push(`<blockquote>${buf.map((b) => inline(esc(b))).join('<br>')}</blockquote>`);
        continue;
      }

      // 表格
      if (line.indexOf('|') >= 0 && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        const head = splitRow(line);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].indexOf('|') >= 0 && !/^\s*$/.test(lines[i])) {
          rows.push(splitRow(lines[i]));
          i++;
        }
        out.push(
          '<table><thead><tr>' +
            head.map((c) => `<th>${inline(esc(c))}</th>`).join('') +
            '</tr></thead><tbody>' +
            rows.map((r) => '<tr>' + r.map((c) => `<td>${inline(esc(c))}</td>`).join('') + '</tr>').join('') +
            '</tbody></table>'
        );
        continue;
      }

      // 列表
      if (isUl(line) || isOl(line)) {
        const items = [];
        while (i < lines.length) {
          const l = lines[i];
          if (isUl(l) || isOl(l)) {
            const indent = (l.match(/^\s*/) || [''])[0].replace(/\t/g, '  ').length;
            const ordered = isOl(l);
            const text = l.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '');
            items.push({ indent, ordered, text });
            i++;
          } else if (/^\s{2,}\S/.test(l) && items.length) {
            // 悬挂续行，接到上一条
            items[items.length - 1].text += ' ' + l.trim();
            i++;
          } else {
            break;
          }
        }
        out.push(listHtml(items));
        continue;
      }

      // 段落
      const buf = [line];
      i++;
      while (
        i < lines.length &&
        !/^\s*$/.test(lines[i]) &&
        !isFence(lines[i]) &&
        !isHeading(lines[i]) &&
        !isHr(lines[i]) &&
        !isQuote(lines[i]) &&
        !isUl(lines[i]) &&
        !isOl(lines[i]) &&
        !(lines[i].indexOf('|') >= 0 && i + 1 < lines.length && isTableSep(lines[i + 1]))
      ) {
        buf.push(lines[i]);
        i++;
      }
      out.push(`<p>${buf.map((b) => inline(esc(b))).join('<br>')}</p>`);
    }

    return { html: out.join('\n'), toc };
  }

  return { render, esc };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = MD;
