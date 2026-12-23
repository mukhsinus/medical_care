/** After middleware/auth: lets only admins through. */
module.exports = (req, res, next) => {
  if (!req.user || req.user.role !== "admin")
    return res.status(403).json({ code: "ADMIN_ONLY", message: "Только для администратора" });
  next();
};
