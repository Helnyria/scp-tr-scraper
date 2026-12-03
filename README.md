## Kurulum

```bash
npm install scp-tr-scraper
```

## Hızlı Başlangıç

### SCP Arama (`search`)

```js
require("scp-tr-scraper").search({ code: "scp-049" }).then(console.log);
```

### Markdown ve Ham HTML (`result.markdown()` / `result.raw()`)

```js
require("scp-tr-scraper").search({ code: "scp-148" }).then((result) => {   
  console.log(result.markdown()); 
  console.log(result.raw());           
});
```

### Rastgele SCP (`random`)

```js
require("scp-tr-scraper").random().then(console.log);
```

### SCP Başlık İsmini / Seri Listesini Alma (`series`)
SCP adını görebilmemiz için ayrı bir istek atmamız gerekiyor.
```js
require("scp-tr-scraper").series({ code: "scp-096" }).then(console.log);
/* 
{
  code: 'SCP-096',
  title: '"Utangaç Adam"',
  fullTitle: 'SCP-096 - "Utangaç Adam"',
  url: 'https://scpvakfi.wikidot.com/scp-096',
  exists: true
}
*/

// Tüm seri listesini alma (varsayılan series: 1):
require("scp-tr-scraper").series().then((list) => console.log(list.length));

// 2. seri için:
require("scp-tr-scraper").series({ series: 2 }).then(console.log);
```


### `.search(options)`

| Parametre | Tip | Zorunlu | Açıklama |
| :--- | :--- | :--- | :--- |
| `code` | `string` | Evet | Çekilecek SCP sayfasının URL kodu (ör. `"scp-173"`, `"scp-001"`, `"dr-clef-in-onerisi"`). |

### `.random()`

Parametre almaz. `random:random-scp` üzerinden rastgele bir SCP kaydını `.search` ile aynı formatta döndürür.

### `.series(options?)`

| Parametre | Tip | Zorunlu | Varsayılan | Açıklama |
| :--- | :--- | :--- | :--- | :--- |
| `code` | `string` | Hayır | - | Belirtilirse yalnızca eşleşen SCP kaydını döndürür; belirtilmezse tüm listeyi dizi olarak döndürür. |
| `series` | `number` | Hayır | `1` | Seri numarası (`1` -> `scp-series`, `2` -> `scp-series-2`, vb.). |

## Dönüş Nesnesi (`search` ve `random`)

Sayfa bulunamazsa `null`, `code` belirtilmezse `ERR_MISSING_SCP_CODE` kodlu `TypeError` fırlatılır. Sayfa bulunduğunda aşağıdaki alanlar döner:

| Alan | Tip | Açıklama |
| :--- | :--- | :--- |
| `url` | `string` | İstek atılan sayfanın tam adresi. |
| `title` | `string \| null` | Sayfa başlığı. |
| `item` | `string \| null` | Madde / Nesne kodu (ör. `"SCP-148"`). |
| `object_class` | `string \| null` | Nesne / Obje sınıfı (ör. `"Güvenli"`, `"Öklid"`, `"Keter"`, `"Thaumiel"`). |
| `special_containment_procedures` | `string \| null` | **Özel Saklama Prosedürleri** bölümü. |
| `description` | `string \| null` | **Açıklama** bölümü. |
| `discovery` | `string \| null` | **Keşif** bölümü. |
| `reference` | `string \| null` | **Referans** bölümü. |
| `additional_document` | `string \| null` | **Ek Belge** bölümü. |
| `addenda` | `Array<{ title, content }>` | `Ek ...`, `Ekleme`, `Eklenti`, `Döküman ...` bölümleri (ör. `Ek 003-01`, `Ekleme`, `Döküman #018-04`). |
| `reports` | `Array<{ title, content }>` | `Olay Raporu`, `Laboratuvar Raporu`, `Sorgu Sonrası Raporu`, `Görüşme Kaydı` vb. raporlar. |
| `images` | `Array<{ image, description }>` | Sayfadaki içerik görselleri ve varsa açıklamaları. |
| `notices` | `string[]` | `UYARI:`, `GENEL BİLDİRİM` veya `.warning-box` uyarı blokları. |
| `proposals` | `Array<{ title, url, exists }>` | `scp-001` gibi merkez sayfalardaki `KOD ADI:` öneri bağlantıları. |
| `collapsible_blocks` | `Array<{ name, title, content }>` | Açılır-kapanır (`collapsible-block`) içerikler. |
| `footnotes` | `Array<{ id, text }>` | Sayfa sonu dipnotları. |
| `other` | `string \| null` | Yukarıdaki kategorilere girmeyen sayfadaki diğer tüm içerikler (ör. `Not 026-A`, `Kronolojik Sıra`, `Ek Notlar`). |
| `content` | `string \| null` | Araç çubukları ve lisans kutusu temizlenmiş tam sayfa metni. |
| `markdown()` | `Function` | Metin alanlarının (`special_containment_procedures`, `description`, `addenda`, `reports`, `collapsible_blocks`, `notices`, `footnotes`, `other`, `content` vb.) Markdown formatındaki kopyasını döndürür. |
| `raw()` | `Function` | `{ html }` döndürür; sayfanın ham HTML kaynağına erişim sağlar. |

## Hata Yönetimi

```js
try {
  const data = await scp.search({ code: "scp-999999" });
  if (!data) {
    console.log("SCP bulunamadı.");
  }
} catch (err) {
  if (err.code === "ERR_MISSING_SCP_CODE") {
    console.error("SCP kodu girilmedi!");
  }
}
```