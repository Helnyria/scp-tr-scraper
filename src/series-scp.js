const cheerio = require('cheerio');
const axios = require('axios');

const BASE_URL = 'https://scpvakfi.wikidot.com';

module.exports = async ({ code, series = 1 } = {}) => {
    const seriesSlug = Number(series) > 1 ? `scp-series-${Number(series)}` : 'scp-series';
    const body = await axios.get(`${BASE_URL}/${seriesSlug}`).catch(() => {
    });
    if (body === undefined) {
        return null;
    }

    const $ = cheerio.load(body.data);
    const list = [];

    $('#page-content li').each((_, el) => {
        const $li = $(el);
        const $a = $li.find('a').first();
        if (!$a.length) return;

        const fullText = $li.text().replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
        const itemCode = $a.text().trim();
        if (!/^SCP-/i.test(itemCode)) return;

        const titlePart = fullText.slice(itemCode.length).replace(/^\s*-\s*/, '').trim();
        const href = $a.attr('href') || '';
        const url = href.startsWith('http') ? href : `${BASE_URL}${href}`;

        list.push({
            code: itemCode,
            title: titlePart || null,
            fullTitle: fullText,
            url,
            exists: !$a.hasClass('newpage')
        });
    });

    if (code !== undefined && code !== null && String(code).trim() !== '') {
        const target = String(code).trim().toLowerCase();
        return list.find((entry) => entry.code.toLowerCase() === target) || null;
    }

    return list;
};
