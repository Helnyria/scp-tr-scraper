const cheerio = require('cheerio');
const URL = 'http://scpvakfi.wikidot.com/random:random-scp';
const axios = require('axios');

module.exports = async () => {
    const body = await axios.get(URL).catch(() => {
    });
    if (body === undefined) {
        return null;
    }
    const $ = cheerio.load(body.data);
    const iframeSrc = $('iframe').first().attr('src');
    if (!iframeSrc) {
        return null;
    }
    const code = iframeSrc.replace(/^.*#https?:\/\/scpvakfi\.wikidot\.com\//i, '').trim();
    if (!code) {
        return null;
    }
    return require('./search-scp.js')({ code });
};
