const cheerio = require('cheerio');
const URL = "http://scpvakfi.wikidot.com/";
const axios = require('axios');

function normalizeText(text) {
    if (!text) return null;
    const cleaned = text
        .replace(/\u00a0/g, ' ')
        .replace(/\{\$[^}]+\}/g, '')
        .replace(/[ \t]+/g, ' ')
        .replace(/ *\n */g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    return cleaned || null;
}

function normalizeLabel(text) {
    return (text || '')
        .replace(/\u00a0/g, ' ')
        .replace(/\s*:\s*$/, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLocaleLowerCase('tr-TR');
}

function wrapMarkdown(inner, marker) {
    if (inner.includes('\n\n')) {
        return inner
            .split(/(\n{2,})/)
            .map((part) => (/^\n+$/.test(part) ? part : wrapMarkdown(part, marker)))
            .join('');
    }
    const match = inner.match(/^(\s*)([\s\S]*?)(\s*)$/);
    if (!match || !match[2]) return inner;
    return `${match[1]}${marker}${match[2]}${marker}${match[3]}`;
}

function nodeToMarkdown($, node) {
    if (!node) return '';
    if (node.type === 'text') {
        return node.data.replace(/\u00a0/g, ' ').replace(/[ \t\r\n]+/g, ' ');
    }
    if (node.type !== 'tag') return '';

    const tag = node.name.toLowerCase();
    const $el = $(node);

    if (
        tag === 'style' ||
        tag === 'script' ||
        tag === 'iframe' ||
        $el.is('.page-rate-widget-box, .licensebox, .footer-wikiwalk-nav, .heritage-emblem, .collapsible-block-folded, .collapsible-block-unfolded-link, .scp-image-block, .image-container, .creditBottomRate, .u-credit-view, .info-container, .rate-box-with-credit-button, .danger-diamond') ||
        ($el.is('div') && !$el.hasClass('collapsible-block-unfolded') && /display\s*:\s*none/i.test($el.attr('style') || ''))
    ) {
        return '';
    }

    if (tag === 'br') return '\n';
    if (tag === 'hr') return '\n---\n\n';

    const childrenMd = () => $el.contents().toArray().map((child) => nodeToMarkdown($, child)).join('');

    if (tag === 'ul' || tag === 'ol') {
        const isOrdered = tag === 'ol';
        const items = $el.children('li').toArray().map((li, idx) => {
            const prefix = isOrdered ? `${idx + 1}. ` : '- ';
            return prefix + nodeToMarkdown($, li).trim();
        });
        return items.length ? items.join('\n') + '\n\n' : '';
    }

    if (tag === 'li') {
        return childrenMd().trim();
    }

    let inner = childrenMd();
    const style = $el.attr('style') || '';

    if (tag === 'del' || tag === 's' || tag === 'strike' || /text-decoration[^;]*line-through/i.test(style)) {
        inner = wrapMarkdown(inner, '~~');
    }
    if (tag === 'strong' || tag === 'b' || /font-weight\s*:\s*(bold|[6-9]00)/i.test(style)) {
        inner = wrapMarkdown(inner, '**');
    }
    if (tag === 'em' || tag === 'i' || /font-style\s*:\s*italic/i.test(style)) {
        inner = wrapMarkdown(inner, '*');
    }
    if (tag === 'code') {
        inner = wrapMarkdown(inner, '`');
    }

    if (tag === 'table') {
        const rows = $el.find('tr').toArray().map((tr) =>
            $(tr).children('th, td').toArray().map((cell) =>
                nodeToMarkdown($, cell).replace(/\s*\n+\s*/g, ' ').trim()
            )
        ).filter((row) => row.length > 0);
        if (!rows.length) return '';
        const colCount = Math.max(...rows.map((r) => r.length));
        const formatRow = (r) => `| ${Array.from({ length: colCount }, (_, i) => r[i] || '').join(' | ')} |`;
        const header = formatRow(rows[0]);
        const separator = `| ${Array.from({ length: colCount }, () => '---').join(' | ')} |`;
        const body = rows.slice(1).map(formatRow);
        return [header, separator, ...body].join('\n') + '\n\n';
    }

    if (tag === 'a') {
        const href = $el.attr('href') || '';
        const match = inner.match(/^(\s*)([\s\S]*?)(\s*)$/);
        const text = match ? match[2] : inner.trim();
        if (!text) return '';
        if (!href || href.startsWith('javascript:')) return inner;
        const fullHref = href.startsWith('http') ? href : URL.replace(/\/$/, '') + href;
        return `${match ? match[1] : ''}[${text}](${fullHref})${match ? match[3] : ''}`;
    }

    if (/^h[1-6]$/.test(tag)) {
        const level = Number(tag[1]);
        const heading = inner.trim();
        return heading ? `${'#'.repeat(level)} ${heading}\n\n` : '';
    }

    if (tag === 'blockquote') {
        const trimmed = normalizeText(inner);
        if (!trimmed) return '';
        return trimmed.split('\n').map((line) => (line.trim() ? `> ${line}` : '')).join('\n') + '\n\n';
    }

    if (tag === 'p' || tag === 'div') {
        const trimmed = inner.trim();
        return trimmed ? `${trimmed}\n\n` : '';
    }

    return inner;
}

function isSectionBoundary($, $el) {
    if (!$el || !$el.length) return true;
    const tag = $el[0].name ? $el[0].name.toLowerCase() : '';
    if (tag === 'hr' || /^h[1-6]$/.test(tag)) return true;
    if ($el.is('.footer-wikiwalk-nav, .licensebox, .collapsible-block, .footnotes-footer, .page-rate-widget-box, .addenda-header')) {
        return true;
    }
    if ($el.is('div') && $el.children('h1, h2, h3, h4, h5, h6').length) {
        return true;
    }

    if (tag === 'p') {
        const $firstStrong = $el.children('strong, b').first();
        if ($firstStrong.length) {
            const strongText = $firstStrong.text().trim();
            const fullText = $el.text().trim();
            if (strongText && fullText.startsWith(strongText)) {
                const afterStrong = fullText.slice(strongText.length);
                if (
                    strongText.endsWith(':') ||
                    afterStrong.startsWith(':') ||
                    fullText === strongText ||
                    /^(ek(lenti|leme)?\b|d[oö]k[uü]man\b|olay\s+raporu|laboratuvar\s+raporu|sorgu\s+sonrası\s+raporu|kısmi\s+kayıtlar|ses\s+kaydı|gözlem\s+kaydı|görüşme\s+kaydı|interview\s+log|not\s+\d+|ek\s+notlar|açıklama|özel\s+(saklama|koruma|muhafaza)\s+prosedürleri|keşif|referans)/i.test(strongText)
                ) {
                    return true;
                }
            }
        }
    }
    return false;
}

function stripLeadingLabel(text, rawLabel, asMarkdown) {
    if (!text) return '';
    const base = normalizeLabel(rawLabel);
    const escaped = base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (asMarkdown) {
        return text.replace(new RegExp(`^\\s*\\*\\*${escaped}\\s*:?\\*\\*\\s*:?\\s*`, 'i'), '').trim();
    }
    return text.replace(new RegExp(`^\\s*${escaped}\\s*:?\\s*`, 'i'), '').trim();
}

function collectBlockContent($, $startBlock, rawLabel, asMarkdown, consumed) {
    const parts = [];
    if (consumed) consumed.add($startBlock[0]);

    const firstRaw = asMarkdown
        ? nodeToMarkdown($, $startBlock[0]).trim()
        : $startBlock.text().trim();
    const firstStripped = stripLeadingLabel(firstRaw, rawLabel, asMarkdown);
    if (firstStripped) {
        parts.push(firstStripped);
    }

    let $next = $startBlock.next();
    while ($next.length && !isSectionBoundary($, $next)) {
        if (consumed) consumed.add($next[0]);
        if (!$next.is('.scp-image-block, .image-container')) {
            const chunk = asMarkdown
                ? normalizeText(nodeToMarkdown($, $next[0]))
                : normalizeText($next.text());
            if (chunk) {
                parts.push(chunk);
            }
        }
        $next = $next.next();
    }

    return normalizeText(parts.join('\n\n'));
}

function collectInlineAfterStrong($, strongEl, rawLabel, asMarkdown, consumed) {
    if (consumed) consumed.add(strongEl[0]);
    const inlineNodes = [];
    let node = strongEl[0].nextSibling;
    const blockTags = new Set(['p', 'div', 'hr', 'br', 'blockquote', 'ul', 'ol', 'table', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'script', 'style', 'iframe']);

    while (node) {
        if (node.type === 'tag' && blockTags.has(node.name.toLowerCase())) {
            break;
        }
        inlineNodes.push(node);
        if (consumed && node.type === 'tag') consumed.add(node);
        node = node.nextSibling;
    }

    const rawText = asMarkdown
        ? inlineNodes.map((n) => nodeToMarkdown($, n)).join('')
        : inlineNodes.map((n) => $(n).text()).join('');

    const cleaned = rawText.replace(/^\s*:\s*/, '').trim();
    return normalizeText(cleaned);
}

function collectSiblingsAfter($, $startEl, asMarkdown, consumed) {
    const parts = [];
    if (consumed) consumed.add($startEl[0]);

    let $next = $startEl.next();
    while ($next.length && !isSectionBoundary($, $next)) {
        if (consumed) consumed.add($next[0]);
        if (!$next.is('.scp-image-block, .image-container')) {
            const chunk = asMarkdown
                ? normalizeText(nodeToMarkdown($, $next[0]))
                : normalizeText($next.text());
            if (chunk) {
                parts.push(chunk);
            }
        }
        $next = $next.next();
    }

    return normalizeText(parts.join('\n\n'));
}

function extractSection($, labelPatterns, asMarkdown = false, consumed = null) {
    const matchesPattern = (norm, pattern) => {
        if (pattern instanceof RegExp) return pattern.test(norm);
        return norm === normalizeLabel(pattern);
    };

    for (const pattern of labelPatterns) {
        const strongEls = $('#page-content strong').filter((_, el) => {
            if ($(el).closest('.licensebox, .footer-wikiwalk-nav, .footnotes-footer, blockquote').length) return false;
            return matchesPattern(normalizeLabel($(el).text()), pattern);
        });

        for (let i = 0; i < strongEls.length; i++) {
            const strongEl = strongEls.eq(i);
            const rawLabel = strongEl.text().trim();
            const $heading = strongEl.closest('h1, h2, h3, h4, h5, h6');
            if ($heading.length) {
                const headingText = normalizeText($heading.text());
                const stripped = stripLeadingLabel(headingText, rawLabel, false);
                if (stripped) {
                    if (consumed) consumed.add($heading[0]);
                    return stripped;
                }
                const content = collectSiblingsAfter($, $heading, asMarkdown, consumed);
                if (content) return content;
                continue;
            }

            const $p = strongEl.closest('p');
            if ($p.length) {
                const content = collectBlockContent($, $p, rawLabel, asMarkdown, consumed);
                if (content) return content;
                continue;
            }

            const inlineContent = collectInlineAfterStrong($, strongEl, rawLabel, asMarkdown, consumed);
            if (inlineContent) return inlineContent;
        }

        const headingEl = $('#page-content h1, #page-content h2, #page-content h3, #page-content h4').filter((_, el) => {
            if ($(el).closest('.licensebox, .footer-wikiwalk-nav, .footnotes-footer, blockquote, .collapsible-block').length) return false;
            const text = $(el).text().trim();
            const labelPart = normalizeLabel(text.split(':')[0]);
            return matchesPattern(labelPart, pattern);
        }).first();

        if (headingEl.length) {
            const text = normalizeText(headingEl.text());
            const colonIdx = text.indexOf(':');
            if (colonIdx !== -1 && text.slice(colonIdx + 1).trim()) {
                if (consumed) consumed.add(headingEl[0]);
                return normalizeText(text.slice(colonIdx + 1));
            }
            const content = collectSiblingsAfter($, headingEl, asMarkdown, consumed);
            if (content) return content;
        }

        const ocbLabel = $('#page-content .objclassbar .ocb-text').filter((_, el) => {
            return matchesPattern(normalizeLabel($(el).text()), pattern);
        }).first();

        if (ocbLabel.length) {
            if (consumed) {
                const bar = ocbLabel.closest('.objclassbar');
                if (bar.length) consumed.add(bar[0]);
            }
            const normalized = normalizeText(ocbLabel.next('.ocb-text').text());
            if (normalized) return normalized;
        }

        const anomBar = $('#page-content .anom-bar-container').filter((_, el) => {
            const $el = $(el);
            if ($el.closest('[style*="display: none"], [style*="display:none"]').length) return false;
            return !/\{\$/.test($el.find('.top-left-box .number').text());
        }).first();

        if (anomBar.length) {
            if (matchesPattern('madde #', pattern) || matchesPattern('nesne #', pattern)) {
                const num = normalizeText(anomBar.find('.top-left-box .number').text());
                if (num) {
                    if (consumed) {
                        const wrap = anomBar.closest('.custom-text-wrap');
                        consumed.add(wrap.length ? wrap[0] : anomBar[0]);
                    }
                    return /^scp-/i.test(num) ? num : `SCP-${num}`;
                }
            }
            if (matchesPattern('nesne sınıfı', pattern) || matchesPattern('obje sınıfı', pattern)) {
                const cls = normalizeText(anomBar.find('.contain-class .class-text').text());
                if (cls) {
                    if (consumed) {
                        const wrap = anomBar.closest('.custom-text-wrap');
                        consumed.add(wrap.length ? wrap[0] : anomBar[0]);
                    }
                    return cls;
                }
            }
        }
    }
    return null;
}

function extractNamedSections($, pattern, asMarkdown = false, consumed = null) {
    const sections = [];
    const seen = new Set();

    $('#page-content p').each((_, el) => {
        const $p = $(el);
        if ($p.closest('.licensebox, .footer-wikiwalk-nav, .footnotes-footer, blockquote').length) return;

        const $firstStrong = $p.children('strong, b').first();
        if (!$firstStrong.length) return;

        const strongText = $firstStrong.text().trim();
        const fullText = $p.text().trim();
        if (!strongText || !fullText.startsWith(strongText)) return;

        const afterStrong = fullText.slice(strongText.length);
        const isHeader = strongText.endsWith(':') || afterStrong.startsWith(':') || fullText === strongText || pattern.test(strongText);
        if (!isHeader || !pattern.test(strongText)) return;

        const title = normalizeLabel(strongText);
        const content = collectBlockContent($, $p, strongText, asMarkdown, consumed);
        const key = `${title}::${content || ''}`;
        if (!seen.has(key) && (title || content)) {
            seen.add(key);
            sections.push({ title, content });
        }
    });

    return sections;
}

function extractImages($, consumed = null) {
    const seen = new Set();
    const images = [];

    $('#page-content img').each((_, el) => {
        const $img = $(el);
        if ($img.closest('.printuser, .licensebox, .heritage-emblem, .page-rate-widget-box, .footer-wikiwalk-nav').length) {
            return;
        }
        const src = $img.attr('src') || null;
        if (!src || src.includes('wikidot.com/avatar.php') || seen.has(src)) {
            return;
        }
        seen.add(src);

        const container = $img.closest('.scp-image-block, .image-container');
        if (consumed && container.length) {
            consumed.add(container[0]);
        }
        const caption = container.length
            ? normalizeText(container.find('.scp-image-caption').first().text())
            : null;

        images.push({
            image: src,
            description: caption
        });
    });

    return images;
}

function extractProposals($, consumed = null) {
    const proposals = [];
    $('#page-content .content-panel p').each((_, el) => {
        const $p = $(el);
        const $a = $p.find('a').first();
        if (!$a.length) return;
        const linkText = $a.text().trim();
        if (!/^(KOD ADI|CODE NAME):/i.test(linkText)) return;

        if (consumed) {
            const panel = $p.closest('.content-panel');
            if (panel.length) consumed.add(panel[0]);
        }

        const href = $a.attr('href') || '';
        const url = href.startsWith('http') ? href : URL.replace(/\/$/, '') + href;
        proposals.push({
            title: normalizeText($p.text()),
            url: url,
            exists: !$a.hasClass('newpage')
        });
    });
    return proposals;
}

function extractNotices($, asMarkdown = false, consumed = null) {
    const notices = [];
    const seen = new Set();
    const addNotice = ($el) => {
        if (consumed && $el.length) consumed.add($el[0]);
        const raw = asMarkdown
            ? $el.contents().toArray().map((node) => nodeToMarkdown($, node)).join('')
            : $el.text();
        const normalized = normalizeText(raw);
        if (normalized && !seen.has(normalized)) {
            seen.add(normalized);
            notices.push(normalized);
        }
    };

    $('#page-content .warning-box, #page-content .orderwrapper, #page-content .overwatch_memo').each((_, el) => addNotice($(el)));
    $('#page-content strong').each((_, el) => {
        const txt = $(el).text().trim();
        if (txt.startsWith('GENEL BİLDİRİM')) {
            const panel = $(el).closest('.content-panel, div');
            addNotice(panel);
        }
    });
    $('#page-content h1').each((_, el) => {
        if ($(el).text().trim() === 'UYARI:') {
            addNotice($(el).parent());
        }
    });

    return notices;
}

function extractCollapsibleBlocks($, asMarkdown = false, consumed = null) {
    const blocks = [];
    $('#page-content .collapsible-block').each((_, el) => {
        const $block = $(el);
        if ($block.closest('.licensebox, .info-container, .creditBottomRate, .u-credit-view, .rate-box-with-credit-button').length) return;

        if (consumed) consumed.add(el);

        let name = null;
        const $prev = $block.prev();
        if ($prev.length && $prev.is('h1, h2, h3, h4, h5, h6')) {
            name = normalizeText($prev.text());
            if (consumed) consumed.add($prev[0]);
        } else if ($prev.length && $prev.is('p') && $prev.children('strong, b').length && $prev.text().trim().length <= 100) {
            name = normalizeText($prev.text());
        }

        const title = normalizeText($block.children('.collapsible-block-folded').find('a').first().text());
        const $contentEl = $block.children('.collapsible-block-unfolded').children('.collapsible-block-content').clone();
        const iframeSrc = $contentEl.find('iframe.html-block-iframe').first().attr('src');
        $contentEl.find('style, script, iframe').remove();
        $contentEl.find('div').each((_, d) => {
            if (/display\s*:\s*none/i.test($(d).attr('style') || '')) {
                $(d).remove();
            }
        });
        const contentRaw = asMarkdown
            ? $contentEl.contents().toArray().map((node) => nodeToMarkdown($, node)).join('')
            : $contentEl.text();
        let content = normalizeText(contentRaw);
        if (!content && iframeSrc) {
            content = iframeSrc.startsWith('http') ? iframeSrc : URL.replace(/\/$/, '') + iframeSrc;
        }
        if (name || title || content) {
            blocks.push({ name, title, content });
        }
    });
    return blocks;
}

function extractFootnotes($, asMarkdown = false, consumed = null) {
    const footnotes = [];
    $('#page-content .footnotes-footer').each((_, el) => {
        if (consumed) consumed.add(el);
    });
    $('#page-content .footnotes-footer .footnote-footer').each((_, el) => {
        const $el = $(el);
        const raw = asMarkdown
            ? $el.contents().toArray().map((node) => nodeToMarkdown($, node)).join('')
            : $el.text();
        const text = normalizeText(raw);
        if (text) {
            footnotes.push({
                id: $el.attr('id') || null,
                text
            });
        }
    });
    return footnotes;
}

function extractOther($, consumed, asMarkdown = false) {
    const parts = [];
    $('#page-content').children().each((_, el) => {
        if (consumed.has(el)) return;
        const $el = $(el);
        const tag = el.name ? el.name.toLowerCase() : '';
        if (
            tag === 'style' ||
            tag === 'script' ||
            tag === 'iframe' ||
            tag === 'hr' ||
            $el.is('.page-rate-widget-box, .licensebox, .footer-wikiwalk-nav, .heritage-emblem, .scp-image-block, .image-container, .footnotes-footer, .creditBottomRate, .u-credit-view, .info-container, .rate-box-with-credit-button') ||
            $el.find('> .page-rate-widget-box').length ||
            ($el.is('div') && !$el.hasClass('collapsible-block-unfolded') && /display\s*:\s*none/i.test($el.attr('style') || ''))
        ) {
            return;
        }
        const chunk = asMarkdown
            ? normalizeText(nodeToMarkdown($, el))
            : normalizeText($el.text());
        if (chunk) {
            parts.push(chunk);
        }
    });
    return parts.length ? normalizeText(parts.join('\n\n')) : null;
}

function extractContent($, asMarkdown = false) {
    const $clone = $('#page-content').clone();
    $clone.find('style, script, iframe, .page-rate-widget-box, .licensebox, .footer-wikiwalk-nav, .heritage-emblem, .collapsible-block-folded, .collapsible-block-unfolded-link, .creditBottomRate, .u-credit-view, .info-container, .rate-box-with-credit-button, .danger-diamond').remove();
    $clone.find('div').each((_, el) => {
        const $el = $(el);
        if (!$el.hasClass('collapsible-block-unfolded') && /display\s*:\s*none/i.test($el.attr('style') || '')) {
            $el.remove();
        }
    });
    if (asMarkdown) {
        const md = $clone.contents().toArray().map((node) => nodeToMarkdown($, node)).join('');
        return normalizeText(md);
    }
    const blocks = $clone.children().toArray().map((el) => normalizeText($(el).text())).filter(Boolean);
    return blocks.length ? normalizeText(blocks.join('\n\n')) : normalizeText($clone.text());
}

function buildResult($, url, html, asMarkdown, consumed) {
    const title = normalizeText($('#page-title').text());
    const item = extractSection($, ['Nesne #', 'Madde #', 'Madde'], asMarkdown, consumed) || title;
    const object_class = extractSection($, [/^nesne\s+s[ıi]+n[ıi]+f[ıi]$/i, /^obje\s+s[ıi]+n[ıi]+f[ıi]$/i], asMarkdown, consumed);
    const special_containment_procedures = extractSection($, ['Özel Saklama Prosedürleri', 'Özel Koruma Prosedürleri', 'Özel Muhafaza Prosedürleri'], asMarkdown, consumed);
    const description = extractSection($, ['Açıklama'], asMarkdown, consumed);
    const discovery = extractSection($, ['Keşif'], asMarkdown, consumed);
    const reference = extractSection($, ['Referans'], asMarkdown, consumed);
    const additional_document = extractSection($, ['Ek Belge', 'Ek Belgeler'], asMarkdown, consumed);
    const addenda = extractNamedSections($, /^(ek(lenti|leme)?\b(?!\s*belge|\s*notlar)|d[oö]k[uü]man\b)/i, asMarkdown, consumed);
    const reports = extractNamedSections($, /(olay\s+raporu|laboratuvar\s+raporu|sorgu\s+sonrası\s+raporu|kısmi\s+kayıtlar|ses\s+kaydı|gözlem\s+kaydı|görüşme\s+kaydı|interview\s+log)/i, asMarkdown, consumed);
    const images = extractImages($, consumed);
    const notices = extractNotices($, asMarkdown, consumed);
    const proposals = extractProposals($, consumed);
    const collapsible_blocks = extractCollapsibleBlocks($, asMarkdown, consumed);
    const footnotes = extractFootnotes($, asMarkdown, consumed);
    const other = extractOther($, consumed, asMarkdown);
    const content = extractContent($, asMarkdown);

    return {
        url,
        title,
        item,
        object_class,
        special_containment_procedures,
        description,
        discovery,
        reference,
        additional_document,
        addenda,
        reports,
        images,
        notices,
        proposals,
        collapsible_blocks,
        footnotes,
        other,
        content
    };
}

module.exports = async ({ code: code } = {}) => {
    if (code === undefined || code === null || String(code).trim() === "") {
        const error = new TypeError("SCP numarası belirtilmedi!");
        error.code = "ERR_MISSING_SCP_CODE";
        throw error;
    }
    const cleanCode = String(code).trim();
    const url = URL + cleanCode;
    const body = await axios.get(url).catch(() => {
    });
    if (body === undefined) {
        return null;
    }
    const $ = cheerio.load(body.data);
    const plain = buildResult($, url, body.data, false, new Set());

    return {
        ...plain,
        markdown: function () {
            return buildResult($, url, body.data, true, new Set());
        },
        raw: function () {
            return {
                html: body.data
            };
        }
    };
};
