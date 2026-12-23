/** Shortcuts that skip checks work only when the server is openly started for development or tests. */
const isDev = () => ["development", "test"].includes(process.env.NODE_ENV);

/** Where the site lives: links in payments, messages and letters lead there. */
const siteUrl = () => (process.env.FRONTEND_URL || "https://medicare.uz").replace(/\/+$/, "");

module.exports = { isDev, siteUrl };
