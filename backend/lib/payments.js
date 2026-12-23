/** Which ways of online payment are switched on and where to send the client. */
const { isDev, siteUrl } = require("./env");

const env = (name) => (process.env[name] || "").trim();
const testMode = (name) => env(name) === "true";
const mock = () => isDev() && testMode("PAYMENTS_MOCK");

const PROVIDERS = {
  payme: {
    ready: () => env("PAYCOM_MERCHANT_ID") && env("PAYCOM_MERCHANT_KEY"),
    test: () => testMode("PAYME_TEST_MODE"),
    link(order) {
      const params = [
        `m=${env("PAYCOM_MERCHANT_ID")}`,
        `ac.order_id=${order._id}`,
        `a=${order.amount * 100}`, // tiyin
        `l=${order.locale || "ru"}`,
        `c=${orderUrl(order)}`,
      ].join(";");
      const host = this.test() ? "https://checkout.test.paycom.uz" : "https://checkout.paycom.uz";
      return `${host}/${Buffer.from(params).toString("base64")}`;
    },
  },
  click: {
    ready: () => env("CLICK_SERVICE_ID") && env("CLICK_MERCHANT_ID") && env("CLICK_SECRET_KEY"),
    test: () => testMode("CLICK_TEST_MODE"),
    link: (order) =>
      "https://my.click.uz/services/pay?" +
      new URLSearchParams({
        service_id: env("CLICK_SERVICE_ID"),
        merchant_id: env("CLICK_MERCHANT_ID"),
        amount: order.amount.toFixed(2),
        transaction_param: String(order._id),
        return_url: orderUrl(order),
      }),
  },
  uzum: {
    ready: () => env("UZUM_SERVICE_ID") && env("UZUM_USERNAME") && env("UZUM_PASSWORD"),
    test: () => testMode("UZUM_TEST_MODE"),
    link: (order) =>
      "https://www.uzumbank.uz/open-service?" +
      new URLSearchParams({
        serviceId: env("UZUM_SERVICE_ID"),
        [env("UZUM_ACCOUNT_FIELD") || "account"]: String(order._id),
        amount: String(order.amount * 100), // tiyin
        redirectUrl: orderUrl(order),
      }),
  },
};

/** The order page. The key is a part of the path: payment systems add their own ?parameters. */
const orderUrl = (order) => `${siteUrl()}/${order.locale || "ru"}/order/${order._id}/${order.accessKey || ""}`;

/** A method in test mode takes no real money, so in production clients do not see it. */
const isOn = (name) => {
  const p = PROVIDERS[name];
  return !!p && (mock() || (!!p.ready() && (isDev() || !p.test())));
};

const available = () => Object.keys(PROVIDERS).filter(isOn);

function paymentLink(name, order) {
  if (mock()) {
    const back = process.env.BACKEND_URL || "http://localhost:8090";
    return `${back}/mock/pay?` + new URLSearchParams({ provider: name, order: String(order._id) });
  }
  return PROVIDERS[name].link(order);
}

module.exports = { available, isOn, paymentLink, orderUrl, mock };
