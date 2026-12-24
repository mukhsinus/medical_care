# Сервер магазина Medicare

Express + MongoDB. Здесь живут каталог, заказы, оплаты, кабинет клиента, админка и Telegram-бот.
Сайт собирается отдельно (корень репозитория, Cloudflare Pages) и берёт каталог из `backend/data/catalog.json`.

## Запуск

```bash
npm install
npm start        # сервер и бот вместе
npm run dev      # то же, перезапускается при правках
npm test         # тесты: нужна любая MongoDB, адрес в TEST_MONGO_URI (по умолчанию локальная)
```

Сервер работает на Railway с Node 22: версия задана в `package.json`.
Настройки лежат в `backend/.env` (в git не попадают) или в переменных Railway.

| Переменная | Зачем | Без неё |
| --- | --- | --- |
| `MONGO_URI`, `JWT_SECRET` | база и вход в кабинет | сервер не запустится |
| `FRONTEND_URL` | адрес сайта в ссылках | `https://medicare.uz` |
| `CORS_ORIGINS` | ещё адреса сайта через запятую | только medicare.uz и localhost |
| `MIN_ORDER_AMOUNT` | минимальный заказ, сум | 500 000 |
| `TELEGRAM_BOT_TOKEN` | коды для входа, новости о заказах, заказы в группу менеджеров | вход только по паролю, менеджеры о заказах не узнают |
| `TELEGRAM_OWNER_IDS` | ещё люди, которым доступны команды бота, через запятую | только владельцы из `bot/handlers.js` |
| `TELEGRAM_BOT_POLLING=off` | не читать сообщения бота на этом сервере | сервер читает сам |
| `PAYCOM_MERCHANT_ID`, `PAYCOM_MERCHANT_KEY` | Payme | способ не показывается |
| `CLICK_SERVICE_ID`, `CLICK_MERCHANT_ID`, `CLICK_SECRET_KEY` | Click | способ не показывается |
| `UZUM_SERVICE_ID`, `UZUM_USERNAME`, `UZUM_PASSWORD`, `UZUM_ACCOUNT_FIELD` | Uzum Bank | способ не показывается |
| `PAYME_TEST_MODE`, `CLICK_TEST_MODE`, `UZUM_TEST_MODE` = `true` | способ в проверке: на рабочем сайте скрыт | способ работает по-настоящему |
| `MAIL_HOST`, `MAIL_PORT`, `MAIL_USER`, `MAIL_PASS`, `MAIL_FROM` | письмо со ссылкой для входа | вход по почте не предлагается |
| `COMPANY_NAME`, `COMPANY_INN`, `COMPANY_BANK`, `COMPANY_ACCOUNT`, `COMPANY_MFO`, `COMPANY_ADDRESS`, `COMPANY_DIRECTOR`, `COMPANY_PHONE`, `COMPANY_VAT` | реквизиты в счёте; удобнее заполнить в админке | вместо счёта выдаётся «Заявка» |

Для разработки: `NODE_ENV=development` и `PAYMENTS_MOCK=true` открывают учебную страницу оплаты вместо Payme, Click и Uzum.

## Адреса для платёжных систем

| Система | Адрес |
| --- | --- |
| Payme | `https://api.medicare.uz/api/paycom/webhook` (старый `/api/payments/payme/callback` тоже работает) |
| Click | `https://api.medicare.uz/api/payments/click/callback` для Prepare и Complete |
| Uzum | `https://api.medicare.uz/api/uzum/check`, `/create`, `/confirm`, `/reverse`, `/status` |

## Каталог

`data/catalog.json`: товары, размеры, цены, коды ИКПУ, фото. Его читают и сервер, и сборка сайта, поэтому
цена в карточке и в заказе всегда одна. Остатки и свои цены менеджер меняет в админке без разработчика.

## Бот

Работает внутри сервера. Можно запустить и отдельно (`npm run bot`): сообщения читает только одна копия,
вторая ждёт. Чтобы заказы приходили в группу, менеджер добавляет туда бота и пишет `/setgroup`.

## Администраторы

```bash
node scripts/CreateAdminUser.js "Имя" 901234567 пароль    # новый кабинет с правами
node scripts/CreateAdminUser.js --promote 901234567       # права для кабинета, который уже есть
node scripts/CreateBotAdmin.js 123456789 aziz             # права на команды бота
```
