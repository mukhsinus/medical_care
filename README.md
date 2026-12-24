# Medicare: сайт магазина

React + Vite, собирается в папку `dist` и живёт на Cloudflare Pages. Сервер, бот и база лежат в [`backend`](backend/README.md).

## Запуск

Нужен Node 20.19 или новее (22.12 и новее тоже подходит).

```bash
npm install
npm run dev      # http://localhost:8080, сервер должен работать на порту 8090
npm run check    # типы, правила кода, тесты строки заказа
npm run build    # готовый сайт в dist
```

Адрес сервера: `VITE_API_URL`. Без неё сайт на localhost ходит в `http://localhost:8090`, а в интернете в `https://api.medicare.uz`.

## Где что лежит

| Что поменять | Где |
| --- | --- |
| Товары, цены, размеры, описания | `backend/data/catalog.json` (один файл на сайт и сервер) |
| Остатки, своя цена, «не продаётся», реквизиты фирмы | в админке `/admin`, код не нужен |
| Фото товаров | оригиналы в `src/assets/items`, после замены `npm run photos` сделает лёгкие копии в `public/p` |
| Тексты на трёх языках | `src/locales/ru.ts`, `uz.ts`, `en.ts` |
| Страницы | `src/pages`, общие части в `src/ui` |
| Как сайт понимает «катетер 20G 50 шт» | `src/lib/parse.ts`, тесты в `scripts/parse.test.mjs` |
| Адреса страниц и сроки хранения файлов у Cloudflare | `public/_redirects` и `public/_headers` |

## Как выложить

Всё, что попало в ветку `main`, выкладывается само: сайт на Cloudflare Pages, сервер на Railway.

Если новый сайт спрашивает у сервера то, чего тот ещё не умеет, вливайте в два шага: сначала папку `backend`,
а когда Railway её выложит, всё остальное.
