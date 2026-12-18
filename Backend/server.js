const dns = require('node:dns');
dns.setServers(['8.8.8.8', '8.8.4.4']);
require("dotenv").config();

const app = require("./src/app");
const connectToDB = require("./src/config/database");

let dbPromise;
function ensureDB() {
  if (!dbPromise) {
    dbPromise = connectToDB();
  }
  return dbPromise;
}

if (require.main === module) {
  ensureDB().then(() => {
    app.listen(3000, () => {
      console.log("Server is running on port 3000");
    });
  });
}

module.exports = async (req, res) => {
  await ensureDB();
  return app(req, res);
};