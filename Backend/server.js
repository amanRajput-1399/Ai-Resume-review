require("dotenv").config();

const app = require("./src/app");
const connectToDB = require("./src/config/database");

let dbPromise = null;

function ensureDB() {
  if (!dbPromise) {
    dbPromise = connectToDB().catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

if (require.main === module) {
  ensureDB()
    .then(() => {
      app.listen(3000, () => {
        console.log("Server is running on port 3000");
      });
    })
    .catch((err) => {
      console.error("Local startup DB error:", err);
      process.exit(1);
    });
}

module.exports = async (req, res) => {
  try {
    await ensureDB();
    return app(req, res);
  } catch (err) {
    console.error("DB connection failed in handler:", err);
    return res.status(500).json({ message: "Database connection failed" });
  }
};