const bcrypt = require("bcryptjs");
const hash = "$2a$10$EOtRqAkY7l6kfIWl55Q3n.hFjn/Yvc6yc0tgWuKOZb8YTBLuu4r2";

console.log("Alice#2026 :", bcrypt.compareSync("Alice#2026", hash));
